// Compiled into both the app and the widget extension. Starting a recording opens the app. Pause, resume and stop are
// LiveActivityIntents, so the system runs them in the app's process from the Lock Screen and Dynamic Island without
// opening it. Either way they reach the app's capture controller through CaptureBridge.
import ActivityKit
import AppIntents
import Foundation

/// The Live Activity shown while recording.
struct RecordingAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// now minus the recorded time, so Text(timerInterval:) counts the right time; moved forward on resume
        var countingFrom: Date
        /// the recorded time when paused (the timer then stands still)
        var pausedSeconds: Double?
    }
    var noteID: String
    var title: String
    var symbol: String
}

enum CaptureAction: Sendable {
    case start(templateID: String)
    case pause, resume, stop
}

/// Set by the app at launch; nil in the widget extension, where intents never run.
@MainActor
enum CaptureBridge {
    static var handle: ((CaptureAction) async -> Void)?
}

enum CaptureKind: String, AppEnum {
    case meeting, clientCall = "client-call", siteWalk = "site-walk", oneOnOne = "one-on-one", incident = "incident-debrief"
    case standup, interview, brainDump = "brain-dump", journal, projectNote = "project-note"

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Note type"
    static let caseDisplayRepresentations: [CaptureKind: DisplayRepresentation] = [
        .meeting: "Meeting", .clientCall: "Client call", .siteWalk: "Site walk", .oneOnOne: "1:1",
        .incident: "Incident debrief", .standup: "Standup", .interview: "Interview",
        .brainDump: "Brain dump", .journal: "Journal", .projectNote: "Project note",
    ]
}

struct StartRecordingIntent: AppIntent {
    static let title: LocalizedStringResource = "Start Recording"
    static let description = IntentDescription("Starts recording a conversation in Margin.")
    static let openAppWhenRun = true

    @Parameter(title: "Note type", default: .meeting) var kind: CaptureKind

    init() {}
    init(kind: CaptureKind) { self.kind = kind }

    func perform() async throws -> some IntentResult {
        await CaptureBridge.handle?(.start(templateID: kind.rawValue))
        return .result()
    }
}

struct StartVoiceNoteIntent: AppIntent {
    static let title: LocalizedStringResource = "Record Voice Note"
    static let description = IntentDescription("Records a voice note in Margin and sorts it into tasks, ideas and notes.")
    static let openAppWhenRun = true

    func perform() async throws -> some IntentResult {
        await CaptureBridge.handle?(.start(templateID: CaptureKind.brainDump.rawValue))
        return .result()
    }
}

struct PauseRecordingIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pause Recording"
    func perform() async throws -> some IntentResult {
        await CaptureBridge.handle?(.pause)
        return .result()
    }
}

struct ResumeRecordingIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Resume Recording"
    func perform() async throws -> some IntentResult {
        await CaptureBridge.handle?(.resume)
        return .result()
    }
}

struct StopRecordingIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Stop Recording"
    func perform() async throws -> some IntentResult {
        await CaptureBridge.handle?(.stop)
        return .result()
    }
}
