// The iCloud sync format (docs/icloud-sync.md): Yogurt's companion protocol shapes, as Swift values.
// Times are milliseconds since 1970, as on the desktop.
import CryptoKit
import Foundation

public enum NotesHash {
    /// SHA-256 hex of the NFC text: the same notes typed on either side hash the same (records.ts notesHash).
    public static func of(_ text: String) -> String {
        SHA256.hash(data: Data(text.precomposedStringWithCanonicalMapping.utf8))
            .map { String(format: "%02x", $0) }.joined()
    }
}

public struct Attendee: Codable, Hashable, Sendable {
    public var name: String
    public var email: String?
    public init(name: String, email: String? = nil) { self.name = name; self.email = email }
}

// MARK: Mac → phone records

public struct MeetingRecord: Codable, Hashable, Sendable {
    public var id: String
    public var title: String
    public var startedAt: Int64
    public var endedAt: Int64?
    public var attendees: [Attendee]
    public var app: String?
    public var trashedAt: Int64?
    /// whisper's language name ("english"), once the Mac has transcribed it
    public var language: String?
}

public struct NotesRecord: Codable, Hashable, Sendable {
    public var meetingId: String
    /// My notes, as the Mac has them
    public var mine: String
    /// the written (enhanced) notes, nil until the Mac has written them
    public var summary: String?
    /// NotesHash of `mine`: the baseHash a setMine op sends back
    public var mineHash: String
}

public struct SegmentLine: Codable, Hashable, Sendable {
    public var startMs: Int64
    public var endMs: Int64
    /// "me" on the mic, the call's name for the other side, nil for Them (or for one mic in a room)
    public var speaker: String?
    public var text: String
    public init(startMs: Int64, endMs: Int64, speaker: String? = nil, text: String) {
        self.startMs = startMs; self.endMs = endMs; self.speaker = speaker; self.text = text
    }
}

public struct SegmentsRecord: Codable, Hashable, Sendable {
    public var meetingId: String
    public var oneMic: Bool
    public var segments: [SegmentLine]
}

/// One record file under desktop/records. Folders and people are passed through for now.
public enum RecordChange: Hashable, Sendable {
    case meeting(MeetingRecord)
    case notes(NotesRecord)
    case segments(SegmentsRecord)
    case deleted(entity: String, id: String)
    case other(entity: String, id: String)

    private struct Envelope: Decodable { var entity: String; var id: String; var deleted: Bool? }
    private struct With<R: Decodable>: Decodable { var record: R }

    public static func decode(_ data: Data) throws -> RecordChange {
        let d = JSONDecoder()
        let env = try d.decode(Envelope.self, from: data)
        if env.deleted == true { return .deleted(entity: env.entity, id: env.id) }
        switch env.entity {
        case "meeting": return .meeting(try d.decode(With<MeetingRecord>.self, from: data).record)
        case "notes": return .notes(try d.decode(With<NotesRecord>.self, from: data).record)
        case "segments": return .segments(try d.decode(With<SegmentsRecord>.self, from: data).record)
        default: return .other(entity: env.entity, id: env.id)
        }
    }
}

public struct Manifest: Codable, Hashable, Sendable {
    public var format: Int
    public var epoch: String
    public var cursor: Int64
    public var at: Int64
}

public struct Ack: Codable, Hashable, Sendable {
    public var lastOp: String
    public var at: Int64
}

// MARK: phone → Mac

/// Margin: a note type as the Mac uses it. Its instruction shapes every write of the meeting's notes there.
public struct MacTemplate: Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var instruction: String
    public init(id: String, name: String, instruction: String) { self.id = id; self.name = name; self.instruction = instruction }
}

public struct Op: Codable, Hashable, Sendable {
    /// setTemplate is Margin's own (handled by app/src/main/margin/icloudSync.ts); the rest are Yogurt's
    public enum Kind: String, Codable, Sendable { case setMine, rename, addToFolder, removeFromFolder, trash, restore, setTemplate, setAction }
    public var kind: Kind
    public var meetingId: String
    public var folderId: String?
    public var text: String?
    public var title: String?
    public var baseHash: String?
    /// setTemplate: the new note type; left out for a plain meeting, which clears it
    public var template: MacTemplate?
    /// setAction (Margin): the action, and what the person decided or changed (title goes in `title`)
    public var actionId: String?
    public var status: String?
    public var detail: String?
    public var priority: String?
    public var repo: String?
    public init(kind: Kind, meetingId: String, folderId: String? = nil, text: String? = nil, title: String? = nil, baseHash: String? = nil,
                template: MacTemplate? = nil) {
        self.kind = kind; self.meetingId = meetingId; self.folderId = folderId; self.text = text; self.title = title; self.baseHash = baseHash
        self.template = template
    }
    public static func setTemplate(_ meetingId: String, _ template: MacTemplate?) -> Op { Op(kind: .setTemplate, meetingId: meetingId, template: template) }
    /// The person's decision on an action (approved, dismissed, proposed again, done), and any edits
    public static func setAction(_ meetingId: String, actionId: String, status: String? = nil, title: String? = nil, priority: String? = nil, repo: String? = nil) -> Op {
        var op = Op(kind: .setAction, meetingId: meetingId, title: title)
        op.actionId = actionId; op.status = status; op.priority = priority; op.repo = repo
        return op
    }
    public static func setMine(_ meetingId: String, text: String, baseHash: String) -> Op { Op(kind: .setMine, meetingId: meetingId, text: text, baseHash: baseHash) }
    public static func rename(_ meetingId: String, title: String) -> Op { Op(kind: .rename, meetingId: meetingId, title: title) }
}

public struct UploadMeeting: Codable, Hashable, Sendable {
    /// "default" for the phone's own "Recording at 3:04 PM", "model" when Apple's model wrote it, "typed" when the person did
    public enum TitleSource: String, Codable, Sendable { case `default`, model, typed }
    public var id: String
    public var title: String
    public var titleSource: TitleSource
    public var startedAt: Int64
    public var endedAt: Int64
    public var attendees: [Attendee]
    /// BCP-47 ("en-AU"); the Mac keeps it so whisper doesn't guess
    public var language: String?
    /// Margin: the note type, for the Mac's notes (Yogurt's validator ignores it)
    public var template: MacTemplate?
    public init(id: String, title: String, titleSource: TitleSource, startedAt: Int64, endedAt: Int64, attendees: [Attendee] = [], language: String? = nil,
                template: MacTemplate? = nil) {
        self.id = id; self.title = title; self.titleSource = titleSource; self.startedAt = startedAt; self.endedAt = endedAt
        self.attendees = attendees; self.language = language; self.template = template
    }
}

public struct DraftLine: Codable, Hashable, Sendable {
    public var startMs: Int64
    public var endMs: Int64
    public var text: String
    public init(startMs: Int64, endMs: Int64, text: String) { self.startMs = startMs; self.endMs = endMs; self.text = text }
}

public struct PhoneDraft: Codable, Hashable, Sendable {
    public var myNotes: String
    public var transcript: [DraftLine]
    public var summary: String?
    public init(myNotes: String, transcript: [DraftLine], summary: String? = nil) {
        self.myNotes = myNotes; self.transcript = transcript; self.summary = summary
    }
}

// MARK: action items (Margin, docs/agent-loop.md)

/// One action item, as the Mac publishes it in desktop/margin/actions/<meeting id>.json
public struct ActionItem: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var meetingId: String
    /// bug, feature, question, decision, task
    public var type: String
    public var title: String
    public var detail: String
    public var quote: String?
    public var atMs: Int64?
    public var owner: String?
    /// high, normal, low
    public var priority: String
    public var repo: String?
    /// proposed, approved, dismissed, in_progress, in_pr, done, blocked
    public var status: String
    public var prUrl: String?
    public var statusNote: String?

    public init(id: String, meetingId: String, type: String, title: String, detail: String, quote: String? = nil, atMs: Int64? = nil,
                owner: String? = nil, priority: String = "normal", repo: String? = nil, status: String = "proposed", prUrl: String? = nil,
                statusNote: String? = nil) {
        self.id = id; self.meetingId = meetingId; self.type = type; self.title = title; self.detail = detail; self.quote = quote
        self.atMs = atMs; self.owner = owner; self.priority = priority; self.repo = repo; self.status = status; self.prUrl = prUrl
        self.statusNote = statusNote
    }

    public static let decisions = ["approved", "dismissed"]
    public var isProposal: Bool { status == "proposed" }
    public var statusLabel: String {
        ["proposed": "To review", "approved": "Approved", "dismissed": "Dismissed", "in_progress": "In progress",
         "in_pr": "In PR", "done": "Done", "blocked": "Blocked"][status] ?? status
    }
}

public struct ActionsRecord: Codable, Hashable, Sendable {
    public var meetingId: String
    public var actions: [ActionItem]
}

public extension Date {
    var epochMs: Int64 { Int64((timeIntervalSince1970 * 1000).rounded()) }
    init(epochMs: Int64) { self.init(timeIntervalSince1970: Double(epochMs) / 1000) }
}
