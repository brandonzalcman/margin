// On-device AI mode: Apple SpeechAnalyzer for the transcript, Apple Foundation Models for titles and notes. Nothing
// leaves the phone. The Mac re-transcribes uploaded recordings with whisper and rewrites the notes with its own model,
// and those replace these drafts when they sync back.
import AVFoundation
import Foundation
import FoundationModels
import MarginKit
import Speech
import SwiftData

enum Transcriber {
    struct Unavailable: LocalizedError { var errorDescription: String? { "On-device transcription isn't available on this device." } }

    /// Final lines with their times. The locale is the phone's, matched to one SpeechTranscriber supports.
    static func transcribe(_ url: URL, locale: Locale = .current) async throws -> (lines: [SegmentLine], language: String) {
        guard SpeechTranscriber.isAvailable else { throw Unavailable() }
        let supported = await SpeechTranscriber.supportedLocale(equivalentTo: locale) ?? Locale(identifier: "en-US")
        let transcriber = SpeechTranscriber(locale: supported, transcriptionOptions: [], reportingOptions: [], attributeOptions: [.audioTimeRange])
        if let install = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
            try await install.downloadAndInstall()
        }
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        let collect = Task {
            var lines: [SegmentLine] = []
            for try await result in transcriber.results {
                let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
                guard !text.isEmpty else { continue }
                lines.append(SegmentLine(startMs: Int64(result.range.start.seconds * 1000), endMs: Int64(result.range.end.seconds * 1000), text: text))
            }
            return lines
        }
        let file = try AVAudioFile(forReading: url)
        if let last = try await analyzer.analyzeSequence(from: file) {
            try await analyzer.finalizeAndFinish(through: last)
        } else {
            await analyzer.cancelAndFinishNow()
        }
        return (try await collect.value, supported.identifier(.bcp47))
    }
}

enum Writer {
    static var isAvailable: Bool {
        if case .available = SystemLanguageModel.default.availability { true } else { false }
    }

    /// The on-device model has a small context: a long transcript is summarised part by part first, as Yogurt does
    /// for a meeting longer than its model's context (enhance.ts summaryPrompt, then the notes from the parts).
    static let chunkChars = 5_000

    /// Notes for a note, written with Yogurt's prompt and the note's template
    static func notes(for note: Note) async throws -> String {
        let template = note.template
        let transcript = NotePrompts.transcriptText(note.transcript)
        if template.kind == .voice {
            let material = try await condensed(transcript)
            return try await respond(NotePrompts.voice(transcript: material.text, mine: note.myNotes, instruction: template.instruction ?? ""))
        }
        let material = try await condensed(transcript)
        let minutes = note.endedAt.map { Int($0.timeIntervalSince(note.startedAt) / 60) }
        // a fixed structure the model fills in, rendered the same way every time; free Markdown if that fails
        if let draft = try? await structured(NotePrompts.enhance(title: note.title, mine: note.myNotes, transcript: material.text, parts: material.parts,
                                                                 minutes: minutes, instruction: template.instruction, structured: true)),
           !draft.sections.isEmpty {
            return draft.markdown(title: note.title)
        }
        return try await respond(NotePrompts.enhance(title: note.title, mine: note.myNotes, transcript: material.text, parts: material.parts,
                                                     minutes: minutes, instruction: template.instruction))
    }

    static func structured(_ prompt: String) async throws -> SummaryDraft {
        let g = try await LanguageModelSession().respond(to: prompt, generating: GeneratedNotes.self).content
        return SummaryDraft(overview: g.overview,
                            sections: g.sections.map { .init(heading: $0.heading, points: $0.points) },
                            decisions: g.decisions, openQuestions: g.openQuestions,
                            nextSteps: g.nextSteps.map { .init(owner: $0.owner, task: $0.task, due: $0.due) })
    }

    /// The transcript as is when it fits, otherwise compact notes on each part
    static func condensed(_ transcript: String) async throws -> (text: String, parts: Bool) {
        let pieces = chunks(transcript)
        guard pieces.count > 1 else { return (transcript, false) }
        var notes: [String] = []
        for (i, piece) in pieces.enumerated() {
            notes.append("Part \(i + 1):\n" + (try await respond(NotePrompts.summary(part: piece, n: i + 1))))
        }
        return (notes.joined(separator: "\n\n"), true)
    }

    static func title(notes: String) async throws -> String {
        let r = try await LanguageModelSession(instructions: NotePrompts.titleInstructions).respond(to: String(notes.prefix(3_000)))
        return r.content.trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: "\"'.")))
    }

    static func respond(_ prompt: String, instructions: String? = nil) async throws -> String {
        let session = instructions.map { LanguageModelSession(instructions: $0) } ?? LanguageModelSession()
        return try await session.respond(to: prompt).content.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func chunks(_ text: String) -> [String] {
        guard text.count > chunkChars else { return [text] }
        var out: [String] = [], current = ""
        for line in text.split(separator: "\n", omittingEmptySubsequences: false) {
            if current.count + line.count > chunkChars, !current.isEmpty { out.append(current); current = "" }
            current += line + "\n"
        }
        if !current.isEmpty { out.append(current) }
        return out
    }
}

// What the on-device model fills in for a meeting's notes (guided generation)
@Generable
struct GeneratedNotes {
    @Guide(description: "One or two sentences: what it was about and what came out of it")
    var overview: String
    @Guide(description: "The topics, most important first, each named after what it is about in a few specific words, never Discussion or Updates", .maximumCount(6))
    var sections: [GeneratedSection]
    @Guide(description: "What was decided, one sentence each; empty if nothing was decided", .maximumCount(6))
    var decisions: [String]
    @Guide(description: "Questions left open; empty if none", .maximumCount(5))
    var openQuestions: [String]
    @Guide(description: "What someone said they would do after the meeting; empty if nobody did", .maximumCount(8))
    var nextSteps: [GeneratedStep]
}

@Generable
struct GeneratedSection {
    @Guide(description: "A specific topic name, at most six words")
    var heading: String
    @Guide(description: "Points with the concrete details (names, numbers, dates), each one full point of up to 20 words", .maximumCount(6))
    var points: [String]
}

@Generable
struct GeneratedStep {
    @Guide(description: "Who will do it, by name, or You for the person these notes are for")
    var owner: String
    @Guide(description: "What they will do")
    var task: String
    @Guide(description: "When, only if it was said; otherwise empty")
    var due: String
}

/// After a recording stops: transcribe, then write notes and a title. A failure here still leaves the note ready to
/// upload, because the Mac transcribes it with whisper anyway.
@MainActor
enum Pipeline {
    static func process(_ note: Note, sync: SyncEngine) async {
        guard let url = note.audioURL else { note.status = .ready; return }
        note.status = .transcribing
        do {
            let (lines, language) = try await Transcriber.transcribe(url)
            note.transcript = lines
            note.language = language
            if Writer.isAvailable, !lines.isEmpty {
                note.status = .writing
                try await write(note)
            }
            note.status = .ready
            note.failure = nil
        } catch {
            note.status = .failed
            note.failure = error.localizedDescription
        }
        try? note.modelContext?.save()
        await sync.pass()
    }

    /// Notes (and a title, if it still has the default one) from the transcript, with the note's template
    static func write(_ note: Note) async throws {
        let written = try await Writer.notes(for: note)
        note.summary = written
        if note.titleSource == .default, let t = try? await Writer.title(notes: written), !t.isEmpty {
            note.title = t
            note.titleSource = .model
        }
    }

    /// After the template changes: the notes are written again from the transcript already there
    static func rewrite(_ note: Note) async {
        guard Writer.isAvailable, !note.transcript.isEmpty else { return }
        let before = note.status
        note.status = .writing
        do { try await write(note) } catch { note.failure = error.localizedDescription }
        note.status = before == .writing ? .ready : before
        try? note.modelContext?.save()
    }
}
