import MarginKit
import SwiftData
import SwiftUI

@main
struct MarginApp: App {
    @State private var sync = SyncEngine()
    @State private var capture = Capture()

    init() {
        // screen titles in Manrope (title-1 large, title-2 inline), as the design system sets them
        let bar = UINavigationBar.appearance()
        bar.largeTitleTextAttributes = [.font: UIFont.manrope(34, weight: 800, style: .largeTitle)]
        bar.titleTextAttributes = [.font: UIFont.manrope(17, weight: 700, style: .headline)]
    }

    var body: some Scene {
        WindowGroup {
            LibraryView()
                .environment(sync)
                .environment(capture)
                .tint(Color.ink)
        }
        .modelContainer(for: Note.self)
    }
}

#if DEBUG
/// Simulator only (no iCloud there): action items as the Mac would publish them, on the newest note
enum SampleData {
    static func actions(_ context: ModelContext) {
        if (try? context.fetchCount(FetchDescriptor<Note>())) == 0 {
            let call = Note(title: "Acme renewal call", startedAt: .now.addingTimeInterval(-26 * 3600), status: .ready)
            call.endedAt = call.startedAt.addingTimeInterval(32 * 60)
            call.templateID = "client-call"
            call.summary = "## What the client needs\n- Renewal for two years if SSO is fixed\n## Pricing\n- Asked for **10% off** a two-year term"
            let dump = Note(title: "Ideas on the walk home", startedAt: .now.addingTimeInterval(-3 * 3600), status: .ready)
            dump.endedAt = dump.startedAt.addingTimeInterval(4 * 60)
            dump.templateID = "brain-dump"
            dump.summary = "## Tasks\n- [ ] Draft the patrol checklist\n## Ideas\n- Weekly digest of open actions"
            let walk = Note(title: "Walk", startedAt: .now.addingTimeInterval(-40 * 60), status: .ready)
            walk.endedAt = walk.startedAt.addingTimeInterval(18 * 60)
            for n in [call, dump, walk] { context.insert(n) }
            try? context.save()
        }
        guard let n = try? context.fetch(FetchDescriptor<Note>(sortBy: [SortDescriptor(\.startedAt, order: .reverse)])).first, n.actions.isEmpty else { return }
        n.title = "Docklands site walk"
        n.status = .ready
        n.failure = nil
        n.templateID = "site-walk"
        n.summary = """
            ## North gate and car park
            - Gate closes properly; keypad is **slow to respond** in the cold
            - Two car park lights out near bay 2
            ## Bay four
            - Padlock on the roller door is **snapped**; replacement needed by Friday
              - Temporary chain fitted for tonight
            ## Actions
            - [ ] Order a new padlock for bay four, Brandon
            - [ ] Log the car park lights with facilities
            """
        n.transcript = [SegmentLine(startMs: 0, endMs: 2400, text: "Okay, starting at the north gate."),
                        SegmentLine(startMs: 64_000, endMs: 67_000, text: "The padlock on bay four is snapped, we need a new one by Friday."),
                        SegmentLine(startMs: 90_000, endMs: 93_000, text: "Can the app show which bays were checked?")]
        func a(_ type: String, _ title: String, _ detail: String, quote: String? = nil, at: Int64? = nil, priority: String = "normal", status: String = "proposed", pr: String? = nil) -> ActionItem {
            ActionItem(id: UUID().uuidString.lowercased(), meetingId: n.id, type: type, title: title, detail: detail, quote: quote, atMs: at,
                       owner: nil, priority: priority, repo: nil, status: status, prUrl: pr, statusNote: nil)
        }
        n.actions = [
            a("bug", "Replace the bay four padlock", "It is snapped; a new one is needed by Friday.", quote: "the padlock on bay four is snapped", at: 64_000, priority: "high"),
            a("feature", "Show which bays were checked", "The patrol app should mark bays as checked during a walk.", quote: "can the app show which bays were checked", at: 90_000),
            a("question", "Who holds the spare gate keys?", "Nobody was sure during the walk."),
            a("task", "Send the walk report to Ada", "", status: "in_pr", pr: "https://github.com/acme/patrol/pull/12"),
        ]
        try? context.save()
    }
}
#endif

/// Hooks capture up to the store, starts sync, then runs a pass every 15 s while the app is in front.
struct SyncDriver: ViewModifier {
    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var phase
    @Environment(SyncEngine.self) private var sync
    @Environment(Capture.self) private var capture

    func body(content: Content) -> some View {
        content
            .onAppear {
                capture.configure(context: context, sync: sync)
                #if DEBUG
                if ProcessInfo.processInfo.arguments.contains("-MarginSampleActions") { SampleData.actions(context) }
                #endif
            }
            .task(id: phase) {
                guard phase == .active else { return }
                await sync.start(context: context)
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(15))
                    await sync.pass()
                }
            }
    }
}
