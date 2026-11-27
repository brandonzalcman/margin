import MarginKit
import SwiftData
import SwiftUI

/// A note as a document: the title, a line of details, your notes in ink, Margin's notes in a softer grey below,
/// then actions. The transcript opens on its own page.
struct NoteView: View {
    @Bindable var note: Note
    @Environment(SyncEngine.self) private var sync
    @Environment(\.dismiss) private var dismiss
    @State private var showTranscript = false
    @FocusState private var writing: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                VStack(alignment: .leading, spacing: 12) {
                    TextField("Untitled", text: Binding(get: { note.title }, set: { note.title = $0; note.titleSource = .typed; note.titleDirty = true }), axis: .vertical)
                        .font(.noteTitle).foregroundStyle(Color.ink)
                    details
                }

                // your words
                TextField("Write notes…", text: Binding(get: { note.myNotes }, set: { note.myNotes = $0; note.mineDirty = true }), axis: .vertical)
                    .font(.noteBody).foregroundStyle(Color.ink).lineSpacing(4)
                    .focused($writing)

                written

                let shown = note.actions.filter { $0.status != "dismissed" }
                if !shown.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        SectionLabel(text: "Actions")
                        ForEach(shown) { ActionRow(note: note, action: $0) }
                    }
                }

                if !note.transcript.isEmpty {
                    Button { showTranscript = true } label: {
                        HStack {
                            Image(systemName: "text.quote")
                            Text("Transcript")
                            Spacer()
                            Text("\(note.transcript.count) lines").foregroundStyle(Color.inkMuted)
                            Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(Color.inkMuted)
                        }
                        .font(.system(size: 15, weight: .medium)).foregroundStyle(Color.ink)
                        .card(padding: 14)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .paperBackground()
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if writing {
                ToolbarItem(placement: .topBarTrailing) { Button("Done") { writing = false }.fontWeight(.semibold) }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Toggle("Keep on this iPhone", systemImage: "lock", isOn: $note.keepOnDevice)
                        .disabled(note.uploaded || note.fromMac)
                    Divider()
                    Button("Delete", systemImage: "trash", role: .destructive) { Task { await sync.trash(note); dismiss() } }
                } label: { Image(systemName: "ellipsis") }
            }
        }
        .sheet(isPresented: $showTranscript) { TranscriptView(note: note) }
        .onDisappear {
            try? note.modelContext?.save()
            Task { await sync.pass() }
        }
    }

    /// The meta line (caption, inkMuted): when, how long, and where it was processed; then the type and status
    private var details: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text([note.startedAt.formatted(.dateTime.weekday(.abbreviated).day().month().hour().minute()), note.durationText, processedOn]
                .compactMap { $0 }.joined(separator: " · "))
                .font(.meta).foregroundStyle(Color.inkMuted)
            HStack(spacing: 6) {
                Menu {
                    Picker("Note type", selection: Binding(get: { note.templateID }, set: { note.templateID = $0; note.templateDirty = true })) {
                        Section("Meetings") { ForEach(NoteTemplate.all.filter { $0.kind == .meeting }) { Label($0.name, systemImage: $0.symbol).tag($0.id) } }
                        Section("Voice notes") { ForEach(NoteTemplate.all.filter { $0.kind == .voice }) { Label($0.name, systemImage: $0.symbol).tag($0.id) } }
                    }
                } label: {
                    HStack(spacing: 4) { Chip(text: note.template.name); Image(systemName: "chevron.down").font(.caption2).foregroundStyle(Color.inkMuted) }
                }
                if note.keepOnDevice { Chip(text: "This iPhone only") }
                StatusBadge(status: note.status)
            }
        }
    }

    /// which AI processed it (the design system asks every note to say)
    private var processedOn: String {
        if note.fromMac || (note.macKnows && note.transcript.first?.speaker != nil) { return "Processed on your Mac" }
        if note.status == .failed { return "Waiting for your Mac" }
        return note.transcript.isEmpty ? "On this iPhone" : "Processed on this iPhone"
    }

    /// Margin's notes, in grey under yours, with Rewrite when the type changed
    @ViewBuilder private var written: some View {
        if let summary = note.summary, !summary.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Rectangle().fill(Color.line).frame(height: 1)
                    if Writer.isAvailable, !note.transcript.isEmpty {
                        Button { Task { await Pipeline.rewrite(note) } } label: {
                            Label(note.status == .writing ? "Writing…" : "Rewrite", systemImage: "sparkles").font(.label)
                        }
                        .buttonStyle(.plain).foregroundStyle(Color.ink)
                        .disabled(note.status == .writing)
                    }
                }
                MarkdownText(summary)
            }
        } else if let failure = note.failure {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "laptopcomputer").foregroundStyle(Color.inkMuted)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Your Mac will write these notes").font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink)
                    Text("\(failure) Once it syncs, your Mac transcribes it with Whisper.").font(.footnote).foregroundStyle(Color.inkMuted)
                }
            }
            .card(padding: 14)
        }
    }
}

/// What was said, line by line
struct TranscriptView: View {
    let note: Note
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                // TranscriptTurn: who (Me in ink, the other side in ink-muted) with a mono timestamp under it, then
                // what was said, always ink (it was said, not written by the AI)
                LazyVStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(note.transcript.enumerated()), id: \.offset) { _, line in
                        let me = line.speaker == "me"
                        HStack(alignment: .firstTextBaseline, spacing: 12) {
                            VStack(alignment: .leading, spacing: 0) {
                                Text(note.oneMic ? "Audio" : me ? "Me" : (line.speaker ?? "Them"))
                                    .font(.footnote.weight(.semibold)).foregroundStyle(me ? Color.ink : Color.inkMuted).lineLimit(1)
                                Text(Duration.milliseconds(line.startMs).formatted(.time(pattern: .minuteSecond)))
                                    .font(.timestamp).foregroundStyle(Color.inkMuted)
                            }
                            .frame(width: 64, alignment: .leading)
                            Text(line.text).font(.uiBody).foregroundStyle(Color.ink).frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .padding(.vertical, 8)
                    }
                }
                .padding(20)
            }
            .paperBackground()
            .navigationTitle("Transcript")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() }.fontWeight(.semibold) }
        }
    }
}

/// Block Markdown for notes: headings, bullets (nested), checkboxes, paragraphs, with inline bold and links
struct MarkdownText: View {
    let source: String
    /// ink-ai: these are the AI's words (pass .ink for words that are the person's)
    var color: Color = .inkAI
    init(_ source: String, color: Color = .inkAI) { self.source = source; self.color = color }

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            ForEach(Array(source.components(separatedBy: "\n").enumerated()), id: \.offset) { i, raw in
                line(raw, first: i == 0)
            }
        }
        .textSelection(.enabled)
    }

    @ViewBuilder private func line(_ raw: String, first: Bool) -> some View {
        let indent = CGFloat(raw.prefix { $0 == " " }.count / 2) * 18
        let s = raw.trimmingCharacters(in: .whitespaces)
        if s.isEmpty {
            EmptyView()
        } else if s.hasPrefix("> ") {
            // the overview: the first thing to read (AI words, so ink-ai like the rest)
            HStack(alignment: .top, spacing: 0) {
                Text(inline(String(s.dropFirst(2)))).font(.noteBody).foregroundStyle(color).lineSpacing(noteLineSpacing)
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.bottom, 6)
        } else if s.hasPrefix("#") {
            let level = s.prefix { $0 == "#" }.count
            Text(inline(String(s.dropFirst(level)).trimmingCharacters(in: .whitespaces)))
                .font(level <= 2 ? .title3 : .callout)
                .foregroundStyle(Color.ink)
                .padding(.top, first ? 0 : 14)
        } else if s.hasPrefix("- [ ] ") || s.lowercased().hasPrefix("- [x] ") {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Image(systemName: s.lowercased().hasPrefix("- [x]") ? "checkmark.square.fill" : "square").foregroundStyle(Color.inkMuted)
                Text(inline(String(s.dropFirst(6))))
            }
            .font(.noteBody).foregroundStyle(color).padding(.leading, indent)
        } else if s.hasPrefix("- ") || s.hasPrefix("* ") {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text("•").foregroundStyle(Color.inkMuted)
                Text(inline(String(s.dropFirst(2))))
            }
            .font(.noteBody).foregroundStyle(color).lineSpacing(3).padding(.leading, indent)
        } else {
            Text(inline(s)).font(.noteBody).foregroundStyle(color).lineSpacing(3)
        }
    }

    private func inline(_ s: String) -> AttributedString {
        var a = (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
        // never bold the AI's words (design system): emphasis is dropped, colour stays
        if color == .inkAI {
            for run in a.runs where run.inlinePresentationIntent?.contains(.stronglyEmphasized) == true {
                a[run.range].inlinePresentationIntent = run.inlinePresentationIntent?.subtracting(.stronglyEmphasized)
            }
        }
        // Ask's citations, [1]: small and in the accent, so they don't interrupt the reading
        var from = a.startIndex
        while from < a.endIndex, let r = a[from...].range(of: "[") {
            guard let close = a[r.upperBound...].range(of: "]"),
                  !String(a[r.upperBound..<close.lowerBound].characters).isEmpty,
                  String(a[r.upperBound..<close.lowerBound].characters).allSatisfy(\.isNumber) else { from = r.upperBound; continue }
            a[r.lowerBound..<close.upperBound].foregroundColor = Color.inkMuted
            a[r.lowerBound..<close.upperBound].font = .footnote.weight(.semibold)
            from = close.upperBound
        }
        return a
    }
}

/// While recording: calm. A big timer, a live level, your notes, and two controls.
struct RecordingView: View {
    @Bindable var note: Note
    @Environment(Capture.self) private var capture
    @FocusState private var writing: Bool

    var body: some View {
        let recorder = capture.recorder
        VStack(spacing: 0) {
            VStack(spacing: 14) {
                HStack {
                    RecordingPill(paused: recorder.isPaused || !recorder.isRecording, seconds: recorder.elapsed)
                    Spacer()
                    Chip(text: note.template.name)
                }
                Text(Duration.seconds(recorder.elapsed).formatted(.time(pattern: recorder.elapsed >= 3600 ? .hourMinuteSecond : .minuteSecond)))
                    .font(.system(size: 64, weight: .light, design: .monospaced))
                    .foregroundStyle(recorder.isPaused ? Color.inkMuted : Color.ink)
                    .contentTransition(.numericText())
                    .padding(.top, 12)
                LevelBars(level: recorder.level, active: recorder.isRecording && !recorder.isPaused)
                if let error = capture.error {
                    Text(error).font(.footnote).foregroundStyle(Color.signal).multilineTextAlignment(.center)
                }
            }
            .padding(.horizontal, 20).padding(.top, 16)

            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    SectionLabel(text: "Your notes")
                    TextField("Type rough notes. Margin fills in the rest.", text: $note.myNotes, axis: .vertical)
                        .font(.noteBody).foregroundStyle(Color.ink).lineSpacing(4)
                        .focused($writing)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(20)
            }
            .contentShape(.rect)
            .onTapGesture { writing = true }

            HStack(spacing: 28) {
                RoundButton(symbol: recorder.isPaused ? "play.fill" : "pause.fill", label: recorder.isPaused ? "Resume" : "Pause") {
                    capture.setPaused(!recorder.isPaused)
                }
                .disabled(!recorder.isRecording)
                RoundButton(symbol: recorder.isRecording ? "stop.fill" : "xmark", label: recorder.isRecording ? "Stop recording" : "Close", size: 76, tint: .signal, filled: true) {
                    capture.stop()
                }
            }
            .padding(.vertical, 18)
            .frame(maxWidth: .infinity)
            .background(Color.surface)
        }
        .background(Color.surface.ignoresSafeArea())
        .interactiveDismissDisabled()
    }
}
