import FoundationModels
import MarginKit
import SwiftData
import SwiftUI

/// Ask across notes, on this iPhone: Yogurt's Ask prompt over the parts of notes that match, with numbered sources.
/// Without Apple Intelligence it still shows the matching parts, so search across transcripts works everywhere.
struct AskView: View {
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<Note> { $0.trashedAt == nil }, sort: \Note.startedAt, order: .reverse) private var notes: [Note]
    @State private var question = ""
    @State private var scope: NoteTemplate.Kind?
    @State private var turns: [Turn] = []
    @State private var busy = false
    @FocusState private var focused: Bool

    struct Turn: Identifiable {
        let id = UUID()
        let question: String
        var answer: String?
        var sources: [AskPart]
        var failure: String?
    }

    private let starters = ["What did I say I'd do this week?", "Open questions from my last client call", "What came up on site walks?"]

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 28) {
                        if turns.isEmpty { intro }
                        ForEach(turns) { turn in
                            TurnView(turn: turn, notes: notes, working: busy && turn.id == turns.last?.id).id(turn.id)
                        }
                    }
                    .padding(20).padding(.bottom, 20)
                }
                .onChange(of: turns.count) { withAnimation { proxy.scrollTo(turns.last?.id, anchor: .top) } }
            }
            .scrollDismissesKeyboard(.interactively)
            .paperBackground()
            .navigationTitle("Ask")
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: Note.self) { NoteView(note: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Menu {
                        Picker("Scope", selection: $scope) {
                            Text("All notes").tag(NoteTemplate.Kind?.none)
                            Text("Meetings").tag(NoteTemplate.Kind?.some(.meeting))
                            Text("Voice notes").tag(NoteTemplate.Kind?.some(.voice))
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Text(scope == nil ? "All notes" : scope == .meeting ? "Meetings" : "Voice notes")
                            Image(systemName: "chevron.down").font(.caption2.weight(.semibold))
                        }
                        .font(.label).foregroundStyle(Color.ink)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() }.fontWeight(.semibold) }
            }
            .safeAreaInset(edge: .bottom) { composer }
            .onAppear { focused = true }
        }
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 16) {
            Image(systemName: "sparkle.magnifyingglass").font(.system(size: 28, weight: .light)).foregroundStyle(Color.ink)
            Text("Ask your notes").font(.noteTitle).foregroundStyle(Color.ink)
            Text(Writer.isAvailable
                 ? "Answers come from this iPhone and point to the notes they rest on."
                 : "Apple Intelligence isn't on here, so Ask shows the parts of your notes that match.")
                .font(.subheadline).foregroundStyle(Color.inkMuted)
            VStack(alignment: .leading, spacing: 8) {
                ForEach(starters, id: \.self) { s in
                    Button { question = s; send() } label: {
                        HStack {
                            Text(s).font(.system(size: 15)).foregroundStyle(Color.ink)
                            Spacer()
                            Image(systemName: "arrow.up.right").font(.caption).foregroundStyle(Color.inkMuted)
                        }
                        .card(padding: 14)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        }
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 10) {
            TextField("Ask about your notes", text: $question, axis: .vertical)
                .font(.system(size: 16)).lineLimit(1...5)
                .focused($focused)
                .onSubmit(send)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(Color.surfaceRaised, in: .rect(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(Color.line, lineWidth: 1))
            let empty = question.trimmingCharacters(in: .whitespaces).isEmpty
            Button(action: send) {
                Image(systemName: "arrow.up").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.surfaceRaised)
                    .frame(width: 38, height: 38)
                    .background(empty || busy ? Color.inkMuted : Color.ink, in: .circle)
            }
            .disabled(empty || busy)
            .accessibilityLabel("Ask")
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .background(Color.surface)
    }

    private func send() {
        let q = question.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty, !busy else { return }
        question = ""
        let parts = notes.filter { scope == nil || $0.template.kind == scope }.flatMap { n in
            Ask.parts(noteID: n.id, title: n.title, startedAt: n.startedAt, written: [n.summary ?? "", n.myNotes], transcript: n.transcript)
        }
        let sources = Ask.rank(parts, question: q)
        let history = turns.compactMap { t in t.answer.map { (question: t.question, answer: $0) } }.suffix(2)
        turns.append(Turn(question: q, sources: sources))
        guard Writer.isAvailable else {
            turns[turns.count - 1].failure = sources.isEmpty ? "Nothing in your notes matches that." : "These parts of your notes match:"
            return
        }
        busy = true
        Task {
            defer { busy = false }
            do {
                let session = LanguageModelSession(instructions: Ask.head)
                let answer = try await session.respond(to: Ask.prompt(parts: sources, question: q, history: Array(history))).content
                turns[turns.count - 1].answer = answer
            } catch {
                turns[turns.count - 1].failure = "Couldn't answer: \(error.localizedDescription)"
            }
        }
    }
}

private struct TurnView: View {
    let turn: AskView.Turn
    let notes: [Note]
    let working: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(turn.question).font(.system(size: 20, weight: .semibold)).foregroundStyle(Color.ink)
            if let answer = turn.answer {
                MarkdownText(answer.replacing(/\s*\[(\d+)\]/) { " [\($0.1)]" })
            } else if let failure = turn.failure {
                Text(failure).font(.subheadline).foregroundStyle(Color.inkMuted)
            } else if working {
                HStack(spacing: 8) { ProgressView().controlSize(.small); Text("Reading your notes…") }
                    .font(.subheadline).foregroundStyle(Color.inkMuted)
            }
            let cited = turn.answer.map { Ask.citations(in: $0, count: turn.sources.count) } ?? Array(1...max(1, turn.sources.count))
            let shown = cited.filter { $0 <= turn.sources.count }
            if !shown.isEmpty, !turn.sources.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    SectionLabel(text: "Sources")
                    ForEach(shown, id: \.self) { n in
                        SourceRow(n: n, part: turn.sources[n - 1], note: notes.first { $0.id == turn.sources[n - 1].noteID })
                    }
                }
            }
        }
    }
}

/// a snippet without its Markdown marks
private func plain(_ s: String) -> String {
    s.split(separator: "\n").map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "#-*[] ")) }
        .filter { !$0.isEmpty }.joined(separator: " · ").replacingOccurrences(of: "**", with: "")
}

private struct SourceRow: View {
    let n: Int
    let part: AskPart
    let note: Note?

    var body: some View {
        let row = HStack(alignment: .top, spacing: 12) {
            Text("\(n)").font(.label.monospacedDigit()).foregroundStyle(Color.ink)
                .frame(width: 22, height: 22).background(Color.surfaceRaised, in: .circle)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(part.title).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.ink).lineLimit(1)
                    Text(part.atMs.map { Duration.milliseconds($0).formatted(.time(pattern: .minuteSecond)) } ?? "notes")
                        .font(.meta).foregroundStyle(Color.inkMuted)
                }
                Text(plain(part.text)).font(.system(size: 13)).foregroundStyle(Color.inkMuted).lineLimit(3)
            }
            Spacer(minLength: 0)
        }
        .card(padding: 12)
        if let note { NavigationLink(value: note) { row }.buttonStyle(.plain) } else { row }
    }
}
