import MarginKit
import SwiftData
import SwiftUI

struct LibraryView: View {
    @Environment(SyncEngine.self) private var sync
    @Environment(Capture.self) private var capture
    @Query(filter: #Predicate<Note> { $0.trashedAt == nil }, sort: \Note.startedAt, order: .reverse) private var notes: [Note]
    @State private var search = ""
    @State private var kind: NoteTemplate.Kind?
    @State private var showSettings = false
    @State private var showAsk = false
    @State private var showActions = false

    private var toReview: Int { notes.reduce(0) { $0 + $1.actions.filter(\.isProposal).count } }

    private var shown: [Note] {
        notes.filter { n in
            (kind == nil || n.template.kind == kind)
                && (search.isEmpty || [n.title, n.myNotes, n.summary ?? "", n.transcriptText].contains { $0.localizedStandardContains(search) })
        }
    }

    /// notes by day, newest first: Today, Yesterday, then dates
    private var days: [(String, [Note])] {
        let cal = Calendar.current
        var out: [(String, [Note])] = []
        for n in shown {
            let label = cal.isDateInToday(n.startedAt) ? "Today" : cal.isDateInYesterday(n.startedAt) ? "Yesterday"
                : n.startedAt.formatted(.dateTime.weekday(.wide).day().month(.wide))
            if out.last?.0 == label { out[out.count - 1].1.append(n) } else { out.append((label, [n])) }
        }
        return out
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 24) {
                    KindFilter(kind: $kind)
                    if notes.isEmpty {
                        EmptyLibrary()
                    } else if shown.isEmpty {
                        Text("No notes match.").font(.meta).foregroundStyle(Color.inkMuted).frame(maxWidth: .infinity).padding(.top, 40)
                    }
                    ForEach(days, id: \.0) { day, items in
                        VStack(alignment: .leading, spacing: 8) {
                            SectionLabel(text: day).padding(.horizontal, 4)
                            VStack(spacing: 0) {
                                ForEach(Array(items.enumerated()), id: \.element.id) { i, note in
                                    NavigationLink(value: note) { NoteRow(note: note) }
                                        .buttonStyle(RowPress())
                                        .contextMenu {
                                            Button("Delete", systemImage: "trash", role: .destructive) { Task { await sync.trash(note) } }
                                        }
                                    if i < items.count - 1 { Rectangle().fill(Color.line).frame(height: 1).padding(.leading, 16) }
                                }
                            }
                            .background(Color.surfaceRaised, in: .rect(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Color.line, lineWidth: 1))
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 120)
            }
            .paperBackground()
            .navigationTitle("Notes")
            .navigationDestination(for: Note.self) { NoteView(note: $0) }
            .searchable(text: $search, prompt: "Search notes and transcripts")
            .refreshable { await sync.pass() }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showActions = true } label: { Image(systemName: "checklist") }
                        .badge(toReview)
                        .accessibilityLabel("Actions")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showAsk = true } label: { Image(systemName: "sparkle.magnifyingglass") }.accessibilityLabel("Ask")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }.accessibilityLabel("Settings")
                }
            }
            .overlay(alignment: .bottom) { RecordButton().padding(.bottom, 12) }
            .fullScreenCover(isPresented: Binding(get: { capture.note != nil }, set: { _ in })) {
                if let note = capture.note { RecordingView(note: note) }
            }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .sheet(isPresented: $showAsk) { AskView() }
            .sheet(isPresented: $showActions) { ReviewView() }
        }
        .modifier(SyncDriver())
    }
}

/// All, meetings or voice notes, as quiet chips
private struct KindFilter: View {
    @Binding var kind: NoteTemplate.Kind?
    var body: some View {
        HStack(spacing: 8) {
            chip("All", nil)
            chip("Meetings", .meeting)
            chip("Voice notes", .voice)
        }
    }
    private func chip(_ title: String, _ value: NoteTemplate.Kind?) -> some View {
        let on = kind == value
        return Button { withAnimation(.snappy) { kind = value } } label: {
            Text(title).font(.label)
                .foregroundStyle(on ? Color.surfaceRaised : Color.inkMuted)
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(on ? Color.ink : Color.surfaceRaised, in: .capsule)
                .overlay(Capsule().strokeBorder(on ? .clear : Color.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

private struct EmptyLibrary: View {
    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "waveform").font(.system(size: 34, weight: .light)).foregroundStyle(Color.inkMuted)
            Text("Nothing here yet").font(.headline).foregroundStyle(Color.ink)
            Text("Record a conversation or a voice note. Margin writes the notes, and notes from your Mac show up here too.")
                .font(.subheadline).foregroundStyle(Color.inkMuted).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 80).padding(.horizontal, 24)
    }
}

/// A row that dims a little when pressed, instead of flashing grey
struct RowPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(configuration.isPressed ? Color.wash : .clear).contentShape(.rect)
    }
}

struct NoteRow: View {
    let note: Note

    private var preview: String? {
        let source = note.summary?.isEmpty == false ? note.summary! : note.myNotes
        // the points, not the headings over them
        let lines = source.split(separator: "\n")
        // the overview says it best; otherwise the points, not the headings over them
        if let lead = lines.first(where: { $0.hasPrefix("> ") }) { return String(lead.dropFirst(2)).replacingOccurrences(of: "**", with: "") }
        let text = lines.filter { !$0.trimmingCharacters(in: .whitespaces).hasPrefix("#") }
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "-*[]x ")) }
            .filter { !$0.isEmpty }.prefix(3).joined(separator: " · ")
        return text.isEmpty ? nil : text.replacingOccurrences(of: "**", with: "")
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: note.template.symbol)
                .font(.system(size: 15))
                .foregroundStyle(Color.inkMuted)
                .frame(width: 32, height: 32)
                .background(Color.wash, in: .rect(cornerRadius: 8))
            VStack(alignment: .leading, spacing: 3) {
                Text(note.title).font(.callout).foregroundStyle(Color.ink).lineLimit(1)
                HStack(spacing: 6) {
                    Text(note.startedAt, format: .dateTime.hour().minute())
                    if let d = note.durationText { Text("·"); Text(d) }
                    if note.template.id != NoteTemplate.meeting.id { Text("·"); Text(note.template.name) }
                    if note.fromMac { Image(systemName: "laptopcomputer").accessibilityLabel("From your Mac") }
                    if note.keepOnDevice { Image(systemName: "lock").accessibilityLabel("Kept on this iPhone") }
                }
                .font(.meta).foregroundStyle(Color.inkMuted)
                if note.status != .ready {
                    StatusBadge(status: note.status).padding(.top, 3)
                } else if let preview {
                    Text(preview).font(.uiBody).foregroundStyle(note.summary?.isEmpty == false ? Color.inkAI : Color.ink).lineLimit(2).padding(.top, 2)
                }
            }
            Spacer(minLength: 0)
            let open = note.actions.filter(\.isProposal).count
            if open > 0 { Chip(text: "\(open)", symbol: "checklist", tint: .ink).accessibilityLabel("\(open) actions to review") }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
    }
}

extension Note {
    var durationText: String? {
        guard let end = endedAt else { return nil }
        let mins = Int(end.timeIntervalSince(startedAt) / 60)
        return mins < 1 ? "<1 min" : mins < 60 ? "\(mins) min" : "\(mins / 60) h \(mins % 60) min"
    }
}

struct StatusBadge: View {
    let status: Note.Status
    var body: some View {
        switch status {
        case .recording: Chip(text: "Recording", tint: .signalText, filled: true)
        case .transcribing: HStack(spacing: 6) { ProgressView().controlSize(.mini); Text("Transcribing") }.font(.label).foregroundStyle(Color.inkMuted)
        case .writing: HStack(spacing: 6) { ProgressView().controlSize(.mini); Text("Writing notes") }.font(.label).foregroundStyle(Color.inkMuted)
        case .failed: Chip(text: "Waiting for your Mac")
        case .ready: EmptyView()
        }
    }
}

/// The floating record control: tap for a meeting, hold for a note type
struct RecordButton: View {
    @Environment(Capture.self) private var capture
    var body: some View {
        Menu {
            Section("Meetings") {
                ForEach(NoteTemplate.all.filter { $0.kind == .meeting }) { t in
                    Button(t.name, systemImage: t.symbol) { Task { await capture.start(template: t) } }
                }
            }
            Section("Voice notes") {
                ForEach(NoteTemplate.all.filter { $0.kind == .voice }) { t in
                    Button(t.name, systemImage: t.symbol) { Task { await capture.start(template: t) } }
                }
            }
        } label: {
            // the record button (signal fill, on-signal text, leading dot): live audio is the only orange
            HStack(spacing: 8) {
                Circle().fill(Color.onSignal).frame(width: 10, height: 10)
                Text("Start recording").font(.callout)
                Image(systemName: "chevron.up").font(.caption.weight(.semibold)).opacity(0.6)
            }
            .foregroundStyle(Color.onSignal)
            .padding(.horizontal, 18).frame(height: 48)
            .background(Color.signal, in: .rect(cornerRadius: 12))
            .sheetShadow()
        } primaryAction: {
            Task { await capture.start(template: .meeting) }
        }
        .accessibilityLabel("Record. Hold to choose a note type.")
    }
}

struct SettingsView: View {
    @Environment(SyncEngine.self) private var sync
    @Environment(\.dismiss) private var dismiss
    @AppStorage("audioRetention") private var retention: AudioRetention = .afterMac

    var body: some View {
        @Bindable var sync = sync
        NavigationStack {
            Form {
                Section {
                    Toggle("Sync with your Mac", isOn: $sync.enabled)
                    LabeledContent("Status") { Text(statusText).foregroundStyle(Color.inkMuted) }
                } header: {
                    Text("iCloud")
                } footer: {
                    Text("Notes go to the Margin folder in your iCloud Drive, and Margin on your Mac reads them from there. Nothing goes to a Margin server.")
                }
                Section {
                    Picker("Delete recordings", selection: $retention) {
                        ForEach(AudioRetention.allCases) { Text($0.label).tag($0) }
                    }
                } header: {
                    Text("Storage")
                } footer: {
                    Text("Only the audio is deleted. Transcripts and notes stay. A recording is never deleted before your Mac has it.")
                }
                Section("On this iPhone") {
                    LabeledContent("Transcription", value: "Apple Speech")
                    LabeledContent("Notes and Ask", value: Writer.isAvailable ? "Apple Intelligence" : "Your Mac")
                }
                Section {
                    LabeledContent("Start Recording", value: "Siri · Shortcuts")
                    LabeledContent("Record Voice Note", value: "Siri · Shortcuts")
                } header: {
                    Text("Quick start")
                } footer: {
                    Text("Put either on the Action Button (Settings → Action Button → Shortcut), or add Margin's control to Control Center.")
                }
                Section("Device") {
                    LabeledContent("ID") { Text(sync.deviceID).font(.caption.monospaced()).foregroundStyle(Color.inkMuted).textSelection(.enabled) }
                }
            }
            .paperBackground()
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() }.fontWeight(.semibold) }
        }
    }

    private var statusText: String {
        switch sync.state {
        case .starting: "Starting"
        case .syncing: "Syncing"
        case .off(let why): why
        case .idle(let at): at.map { "Synced \($0.formatted(.relative(presentation: .named)))" } ?? "Ready"
        }
    }
}
