import Foundation
import MarginKit
import Observation
import SwiftData
import UIKit

/// iCloud sync with the Mac (docs/icloud-sync.md). Each pass pushes this phone's recordings and edits, pulls the Mac's
/// changed records, then tidies up what the Mac has acknowledged. Passes never overlap.
@MainActor
@Observable
final class SyncEngine {
    enum State: Equatable { case starting, off(String), idle(Date?), syncing }
    private(set) var state: State = .starting

    private var folder: ICloudFolder?
    private var context: ModelContext?
    private var running = false

    private let defaults = UserDefaults.standard
    let deviceID: String = {
        if let id = UserDefaults.standard.string(forKey: "deviceID") { return id }
        let id = "iphone-" + UUID().uuidString.lowercased()
        UserDefaults.standard.set(id, forKey: "deviceID")
        return id
    }()
    /// record file key → modification time last read (so unchanged files aren't decoded again)
    private var seen: [String: Double] {
        get { defaults.dictionary(forKey: "seenRecords") as? [String: Double] ?? [:] }
        set { defaults.set(newValue, forKey: "seenRecords") }
    }

    var enabled: Bool {
        get { defaults.object(forKey: "syncEnabled") as? Bool ?? true }
        set { defaults.set(newValue, forKey: "syncEnabled"); Task { await start(context: context) } }
    }

    func start(context: ModelContext?) async {
        self.context = context
        guard enabled else { folder = nil; state = .off("Turned off"); return }
        // the container lookup can block, so it is kept off the main thread
        let root = await Task.detached { FileManager.default.url(forUbiquityContainerIdentifier: ICloudFolder.containerID)?.appending(path: "Documents") }.value
        guard let root else {
            folder = nil
            state = .off("iCloud Drive isn't available. Sign in to iCloud, or set a development team with the iCloud capability.")
            return
        }
        let f = ICloudFolder(root: root, deviceID: deviceID)
        folder = f
        let name = UIDevice.current.name
        try? await off { try $0.writeDevice(name: name) }
        state = .idle(nil)
        await pass()
    }

    private func off<T: Sendable>(_ work: @escaping @Sendable (ICloudFolder) throws -> T) async throws -> T {
        guard let f = folder else { throw CocoaError(.fileNoSuchFile) }
        return try await Task.detached { try work(f) }.value
    }

    func pass() async {
        guard let context, !running else { return }
        running = true
        defer { running = false }
        if folder != nil {
            state = .syncing
            do {
                try await push(context)
                try await pull(context)
                try await tidy(context)
                state = .idle(.now)
            } catch {
                state = .off(error.localizedDescription)
            }
        }
        applyRetention(context)
        try? context.save()
    }

    var retention: AudioRetention {
        get { AudioRetention(rawValue: defaults.string(forKey: "audioRetention") ?? "") ?? .afterMac }
        set { defaults.set(newValue.rawValue, forKey: "audioRetention") }
    }

    /// Audio goes per the setting; the transcript and notes stay. Audio still on its way to the Mac is never deleted.
    private func applyRetention(_ context: ModelContext) {
        let policy = retention
        guard policy != .never, let notes = try? context.fetch(FetchDescriptor<Note>(predicate: #Predicate { $0.audioFile != nil })) else { return }
        for note in notes where note.status == .ready || note.status == .failed {
            let facts = AudioRetention.Facts(hasTranscript: !note.transcript.isEmpty, syncs: enabled && !note.keepOnDevice,
                                             macHasIt: note.macKnows, endedAt: note.endedAt)
            guard policy.deletes(facts), let url = note.audioURL else { continue }
            try? FileManager.default.removeItem(at: url)
            note.audioFile = nil
        }
    }

    /// Deleting a note the Mac knows about moves it to the Trash on the Mac too (it can be restored there).
    func trash(_ note: Note) async {
        if note.macKnows, folder != nil {
            let op = Op(kind: .trash, meetingId: note.id)
            _ = try? await off { try $0.writeOp(op) }
        }
        if let url = note.audioURL { try? FileManager.default.removeItem(at: url) }
        context?.delete(note)
        try? context?.save()
    }

    // MARK: phone → Mac

    private func push(_ context: ModelContext) async throws {
        let notes = try context.fetch(FetchDescriptor<Note>(predicate: #Predicate { !$0.keepOnDevice }))
        for note in notes {
            let finished = note.status == .ready || note.status == .failed
            if finished, !note.uploaded, !note.fromMac, let audio = note.audioURL, let ended = note.endedAt {
                let meeting = UploadMeeting(id: note.id, title: note.title, titleSource: note.titleSource,
                                            startedAt: note.startedAt.epochMs, endedAt: ended.epochMs, language: note.language,
                                            template: note.template.forMac)
                let draft = PhoneDraft(myNotes: note.myNotes,
                                       transcript: note.transcript.map { DraftLine(startMs: $0.startMs, endMs: $0.endMs, text: $0.text) },
                                       summary: note.summary)
                try await off { try $0.writeRecording(meeting, draft: draft, audio: audio) }
                note.uploaded = true
                // the draft carries the current notes and title
                note.mineDirty = false
                note.titleDirty = false
                note.templateDirty = false
            }
            guard note.macKnows else { continue }
            if note.mineDirty, let base = note.macMineHash {
                let op = Op.setMine(note.id, text: note.myNotes, baseHash: base)
                try await off { try $0.writeOp(op) }
                note.mineDirty = false
            }
            if note.titleDirty {
                let op = Op.rename(note.id, title: note.title)
                try await off { try $0.writeOp(op) }
                note.titleDirty = false
            }
            // the Mac writes its notes again with the new type, and they sync back here
            if note.templateDirty {
                let op = Op.setTemplate(note.id, note.template.forMac)
                try await off { try $0.writeOp(op) }
                note.templateDirty = false
            }
        }
    }

    // MARK: Mac → phone

    private func pull(_ context: ModelContext) async throws {
        if let manifest = try await off({ try $0.manifest() }), manifest.epoch != defaults.string(forKey: "macEpoch") {
            // a new log on the Mac: everything is read again
            seen = [:]
            defaults.set(manifest.epoch, forKey: "macEpoch")
        }
        var seen = self.seen
        let files = try await off { try $0.recordFiles() }
        for file in files where seen[file.key] != file.modified.timeIntervalSince1970 {
            let change = try await off { try $0.read(file) }
            try apply(change, context)
            seen[file.key] = file.modified.timeIntervalSince1970
        }
        // the Mac's action items, a file per meeting
        for file in try await off({ try $0.actionFiles() }) where seen[file.key] != file.modified.timeIntervalSince1970 {
            let record = try await off { try $0.readActions(file) }
            // no note for it yet: read again on a later pass, once its meeting has arrived
            guard let n = try note(record.meetingId, context) else { continue }
            n.actions = record.actions
            seen[file.key] = file.modified.timeIntervalSince1970
        }
        self.seen = seen
    }

    // MARK: action items

    /// The person's decision (approved, dismissed, proposed again, done): shown at once, sent to the Mac, which
    /// publishes the result back. Agents only ever see what was approved.
    func decide(_ note: Note, action id: String, status: String) async {
        guard let i = note.actions.firstIndex(where: { $0.id == id }) else { return }
        note.actions[i].status = status
        try? context?.save()
        guard folder != nil else { return }
        let op = Op.setAction(note.id, actionId: id, status: status)
        _ = try? await off { try $0.writeOp(op) }
    }

    func editAction(_ note: Note, action id: String, title: String? = nil, priority: String? = nil, repo: String? = nil) async {
        guard let i = note.actions.firstIndex(where: { $0.id == id }) else { return }
        if let title { note.actions[i].title = title }
        if let priority { note.actions[i].priority = priority }
        if let repo { note.actions[i].repo = repo.isEmpty ? nil : repo }
        try? context?.save()
        guard folder != nil else { return }
        let op = Op.setAction(note.id, actionId: id, title: title, priority: priority, repo: repo)
        _ = try? await off { try $0.writeOp(op) }
    }

    private func note(_ id: String, _ context: ModelContext) throws -> Note? {
        try context.fetch(FetchDescriptor<Note>(predicate: #Predicate { $0.id == id })).first
    }

    private func apply(_ change: RecordChange, _ context: ModelContext) throws {
        switch change {
        case .meeting(let m):
            let n: Note
            if let existing = try note(m.id, context) { n = existing } else {
                n = Note(id: m.id, title: m.title, titleSource: .typed, startedAt: Date(epochMs: m.startedAt), status: .ready, fromMac: true)
                context.insert(n)
            }
            n.macKnows = true
            if !n.titleDirty { n.title = m.title }
            n.startedAt = Date(epochMs: m.startedAt)
            n.endedAt = m.endedAt.map { Date(epochMs: $0) }
            n.trashedAt = m.trashedAt.map { Date(epochMs: $0) }
        case .notes(let r):
            guard let n = try note(r.meetingId, context) else { return }
            n.macMineHash = r.mineHash
            // typed here and not sent yet: the next op carries it, and the Mac merges
            if !n.mineDirty { n.myNotes = r.mine }
            if let s = r.summary, !s.isEmpty { n.summary = s }
        case .segments(let r):
            guard let n = try note(r.meetingId, context), !r.segments.isEmpty else { return }
            n.transcript = r.segments
            n.oneMic = r.oneMic
        case .deleted(entity: "meeting", let id):
            if let n = try note(id, context), !n.keepOnDevice {
                if let url = n.audioURL { try? FileManager.default.removeItem(at: url) }
                context.delete(n)
            }
        case .deleted, .other:
            break
        }
    }

    // MARK: tidy

    private func tidy(_ context: ModelContext) async throws {
        if let ack = try await off({ try $0.ack() }) {
            try await off { try $0.pruneOps(through: ack.lastOp) }
        }
        // a recording folder is done once the Mac has made the meeting from it
        for id in try await off({ try $0.pendingRecordings() }) where try note(id, context)?.macKnows == true {
            try await off { try $0.removeRecording(id) }
        }
    }
}
