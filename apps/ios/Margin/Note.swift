import Foundation
import MarginKit
import SwiftData

/// One note in the library: recorded on this iPhone, or a meeting that came from the Mac through iCloud.
@Model
final class Note {
    enum Status: String, Codable { case recording, transcribing, writing, ready, failed }

    @Attribute(.unique) var id: String
    var title: String
    var titleSource: UploadMeeting.TitleSource
    var startedAt: Date
    var endedAt: Date?
    /// what the person typed; shown in the primary colour, as in Granola
    var myNotes: String
    /// the written notes: Apple's model on this phone at first, the Mac's once it has written them
    var summary: String?
    var transcript: [SegmentLine]
    var oneMic: Bool
    var language: String?
    /// file name in Application Support/Recordings
    var audioFile: String?
    var status: Status
    var failure: String?
    var trashedAt: Date?
    /// NoteTemplate id: what kind of note it is and how its notes are written
    var templateID: String = "meeting"
    /// the type changed since the Mac last heard it (sent as a setTemplate op)
    var templateDirty: Bool = false
    /// action items the Mac found in it, for the person to review (docs/agent-loop.md)
    var actions: [ActionItem] = []

    // MARK: sync state (docs/icloud-sync.md)

    /// "Keep on this iPhone": never written to iCloud
    var keepOnDevice: Bool
    /// came from the Mac (the phone has no audio for it)
    var fromMac: Bool
    /// this phone's recording folder is written to iCloud
    var uploaded: Bool
    /// the Mac has published a meeting record with this id
    var macKnows: Bool
    /// the Mac's mineHash: the baseHash of the next setMine op
    var macMineHash: String?
    /// typed here since the Mac's text arrived, not yet sent as an op
    var mineDirty: Bool
    var titleDirty: Bool

    init(id: String = UUID().uuidString.lowercased(), title: String, titleSource: UploadMeeting.TitleSource = .default,
         startedAt: Date = .now, status: Status = .recording, fromMac: Bool = false) {
        self.id = id
        self.title = title
        self.titleSource = titleSource
        self.startedAt = startedAt
        self.myNotes = ""
        self.transcript = []
        self.oneMic = true
        self.status = status
        self.keepOnDevice = false
        self.fromMac = fromMac
        self.uploaded = false
        self.macKnows = fromMac
        self.mineDirty = false
        self.titleDirty = false
    }

    var audioURL: URL? { audioFile.map { Note.recordingsDir.appending(path: $0) } }

    static let recordingsDir: URL = {
        let dir = URL.applicationSupportDirectory.appending(path: "Recordings", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    static func defaultTitle(_ date: Date) -> String { "Recording at \(date.formatted(date: .omitted, time: .shortened))" }

    var transcriptText: String { transcript.map(\.text).joined(separator: "\n") }

    var template: NoteTemplate { NoteTemplate.named(templateID) }
}
