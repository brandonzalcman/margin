import MarginKit
import SwiftData
import SwiftUI

/// Review: the action items the Mac found, across every note, for the person to approve before any agent sees them.
struct ReviewView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(SyncEngine.self) private var sync
    @Query(filter: #Predicate<Note> { $0.trashedAt == nil }, sort: \Note.startedAt, order: .reverse) private var notes: [Note]
    @State private var show: Show = .review

    enum Show: String, CaseIterable { case review = "To review", working = "In progress", done = "Done" }

    private func matches(_ a: ActionItem, _ s: Show) -> Bool {
        switch s {
        case .review: a.isProposal
        case .working: ["approved", "in_progress", "in_pr", "blocked"].contains(a.status)
        case .done: a.status == "done"
        }
    }
    private func count(_ s: Show) -> Int { notes.reduce(0) { $0 + $1.actions.filter { matches($0, s) }.count } }

    var body: some View {
        let groups = notes.map { n in (n, n.actions.filter { matches($0, show) }) }.filter { !$0.1.isEmpty }
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    HStack(spacing: 8) {
                        ForEach(Show.allCases, id: \.self) { s in
                            let on = show == s, n = count(s)
                            Button { withAnimation(.snappy) { show = s } } label: {
                                HStack(spacing: 5) {
                                    Text(s.rawValue)
                                    if n > 0 { Text("\(n)").foregroundStyle(on ? Color.surfaceRaised.opacity(0.7) : Color.inkMuted) }
                                }
                                .font(.label)
                                .foregroundStyle(on ? Color.surfaceRaised : Color.inkMuted)
                                .padding(.horizontal, 12).padding(.vertical, 6)
                                .background(on ? Color.ink : Color.surfaceRaised, in: .capsule)
                                .overlay(Capsule().strokeBorder(on ? .clear : Color.line, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    if groups.isEmpty {
                        VStack(spacing: 10) {
                            Image(systemName: "checklist").font(.system(size: 30, weight: .light)).foregroundStyle(Color.inkMuted)
                            Text(show == .review ? "All caught up" : "Nothing here").font(.headline).foregroundStyle(Color.ink)
                            if show == .review {
                                Text("Once a meeting's notes are written, your Mac finds what needs doing. Approve items here before an agent works on them.")
                                    .font(.subheadline).foregroundStyle(Color.inkMuted).multilineTextAlignment(.center)
                            }
                        }
                        .frame(maxWidth: .infinity).padding(.top, 60).padding(.horizontal, 20)
                    }

                    ForEach(groups, id: \.0.id) { note, items in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack(spacing: 6) {
                                Image(systemName: note.template.symbol)
                                Text(note.title).lineLimit(1)
                                Text("·")
                                Text(note.startedAt, format: .dateTime.day().month())
                            }
                            .font(.sectionHeader).foregroundStyle(Color.inkMuted)
                            ForEach(items) { ActionRow(note: note, action: $0) }
                        }
                    }
                }
                .padding(16).padding(.bottom, 80)
            }
            .paperBackground()
            .navigationTitle("Actions")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() }.fontWeight(.semibold) } }
            .overlay(alignment: .bottom) {
                if show == .review, !groups.isEmpty {
                    Button {
                        Task { for (n, items) in groups { for a in items { await sync.decide(n, action: a.id, status: "approved") } } }
                    } label: {
                        Label("Approve all \(count(.review))", systemImage: "checkmark")
                            .font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.surfaceRaised)
                            .padding(.horizontal, 20).padding(.vertical, 12)
                            .background(Color.ink, in: .capsule)
                            .shadow(color: .black.opacity(0.15), radius: 12, y: 4)
                    }
                    .buttonStyle(.plain)
                    .padding(.bottom, 12)
                }
            }
        }
    }
}

/// ActionItem (design system): a checkable row with the action, a meta line (type, owner, when said) and the agent
/// status (Open, In PR, Done). Proposals wait for the person: Approve or Dismiss before any agent sees them.
struct ActionRow: View {
    let note: Note
    let action: ActionItem
    @Environment(SyncEngine.self) private var sync
    @State private var editing = false

    private var done: Bool { action.status == "done" }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Button {
                Task { await sync.decide(note, action: action.id, status: done ? "approved" : "done") }
            } label: {
                Image(systemName: done ? "checkmark.square.fill" : "square")
                    .font(.system(size: 20)).foregroundStyle(done ? Color.inkMuted : Color.ink)
            }
            .buttonStyle(.plain)
            .disabled(action.isProposal)
            .accessibilityLabel(done ? "Mark not done" : "Mark done")

            VStack(alignment: .leading, spacing: 4) {
                Text(action.title)
                    .font(.uiBody).foregroundStyle(done ? Color.inkMuted : Color.ink)
                    .strikethrough(done, color: .inkMuted)
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    status
                    Text(meta).font(.meta).foregroundStyle(Color.inkMuted)
                }
                if !action.detail.isEmpty {
                    Text(action.detail).font(.uiBody).foregroundStyle(Color.inkAI)
                }
                if let quote = action.quote {
                    Text("“\(quote)”").font(.footnote.italic()).foregroundStyle(Color.inkMuted)
                }
                if let pr = action.prUrl, let url = URL(string: pr) {
                    Link(destination: url) {
                        Label(pr.replacingOccurrences(of: "https://github.com/", with: ""), systemImage: "arrow.triangle.pull")
                            .font(.meta).foregroundStyle(Color.ink).underline()
                    }
                }
                if let n = action.statusNote, !action.isProposal { Text(n).font(.meta).foregroundStyle(Color.inkMuted) }
                if action.isProposal {
                    HStack(spacing: 8) {
                        Button("Approve") { Task { await sync.decide(note, action: action.id, status: "approved") } }
                            .buttonStyle(.margin(.primary, compact: true))
                        Button("Dismiss") { Task { await sync.decide(note, action: action.id, status: "dismissed") } }
                            .buttonStyle(.margin(.secondary, compact: true))
                        Spacer()
                        Button { editing = true } label: { Image(systemName: "pencil").foregroundStyle(Color.inkMuted).padding(8) }
                            .buttonStyle(.plain).accessibilityLabel("Edit")
                    }
                    .padding(.top, 6)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 12).padding(.horizontal, 16)
        .background(Color.surfaceRaised, in: .rect(cornerRadius: 16))
        .opacity(action.status == "dismissed" ? 0.6 : 1)
        .contextMenu {
            if !action.isProposal { Button("Back to review", systemImage: "arrow.uturn.backward") { Task { await sync.decide(note, action: action.id, status: "proposed") } } }
            Button("Edit", systemImage: "pencil") { editing = true }
        }
        .sheet(isPresented: $editing) { EditActionView(note: note, action: action) }
    }

    private var meta: String {
        var parts = [action.type.capitalized]
        if action.priority == "high" { parts.append("High priority") }
        if let owner = action.owner, !owner.isEmpty { parts.append(owner) }
        if let at = action.atMs { parts.append("said at \(Duration.milliseconds(at).formatted(.time(pattern: .minuteSecond)))") }
        if let repo = action.repo { parts.append(repo) }
        return parts.joined(separator: " · ")
    }

    @ViewBuilder private var status: some View {
        switch action.status {
        case "proposed": Chip(text: "To review")
        case "approved": Chip(text: "Open")
        case "in_progress": Chip(text: "Working", tint: .ink)
        case "in_pr": Chip(text: "In PR", tint: .ink)
        case "done": Chip(text: "Done", tint: .positive)
        case "blocked": Chip(text: "Blocked", tint: .critical)
        case "dismissed": Chip(text: "Dismissed")
        default: Chip(text: action.statusLabel)
        }
    }
}

struct EditActionView: View {
    let note: Note
    let action: ActionItem
    @Environment(SyncEngine.self) private var sync
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var priority = "normal"
    @State private var repo = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Title") { TextField("Title", text: $title, axis: .vertical) }
                Section {
                    Picker("Priority", selection: $priority) {
                        ForEach(["high", "normal", "low"], id: \.self) { Text($0.capitalized).tag($0) }
                    }
                    .pickerStyle(.segmented)
                } header: { Text("Priority") }
                Section {
                    TextField("owner/name", text: $repo).textInputAutocapitalization(.never).autocorrectionDisabled()
                } header: { Text("Repo") } footer: { Text("Where an agent should do the work.") }
            }
            .paperBackground()
            .navigationTitle("Edit action")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            await sync.editAction(note, action: action.id, title: title == action.title ? nil : title,
                                                  priority: priority == action.priority ? nil : priority,
                                                  repo: repo == (action.repo ?? "") ? nil : repo)
                            dismiss()
                        }
                    }
                    .fontWeight(.semibold)
                    .disabled(title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear { title = action.title; priority = action.priority; repo = action.repo ?? "" }
        }
        .presentationDetents([.medium, .large])
    }
}
