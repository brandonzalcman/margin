import Foundation

/// The phone's side of the iCloud folder (docs/icloud-sync.md). This phone writes only under phones/<deviceID>/ and
/// reads desktop/. All file access goes through NSFileCoordinator, as iCloud requires.
public struct ICloudFolder: Sendable {
    public static let containerID = "iCloud.app.margin"

    public let root: URL
    public let deviceID: String

    public init(root: URL, deviceID: String) {
        self.root = root
        self.deviceID = deviceID
    }

    var phone: URL { root.appending(path: "phones/\(deviceID)", directoryHint: .isDirectory) }
    var desktop: URL { root.appending(path: "desktop", directoryHint: .isDirectory) }
    var records: URL { desktop.appending(path: "records", directoryHint: .isDirectory) }

    // MARK: writing (this phone's folder only)

    public func writeDevice(name: String, now: Date = .now) throws {
        struct Device: Encodable { var id: String; var name: String; var platform = "ios"; var createdAt: Int64 }
        try write(JSONEncoder().encode(Device(id: deviceID, name: name, createdAt: now.epochMs)), to: phone.appending(path: "device.json"))
    }

    /// The file name sorts by time: "<13-digit ms>-<uuid>.json"
    @discardableResult
    public func writeOp(_ op: Op, now: Date = .now) throws -> String {
        let name = String(format: "%013lld", now.epochMs) + "-" + UUID().uuidString.lowercased() + ".json"
        try write(JSONEncoder().encode(op), to: phone.appending(path: "ops/\(name)"))
        return name
    }

    /// The audio and draft go first, and meeting.json last: once it's there, the Mac knows the folder is complete.
    public func writeRecording(_ meeting: UploadMeeting, draft: PhoneDraft, audio: URL) throws {
        let dir = phone.appending(path: "recordings/\(meeting.id)", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let target = dir.appending(path: "audio.wav")
        var error: NSError?
        var thrown: Error?
        NSFileCoordinator().coordinate(readingItemAt: audio, options: [], writingItemAt: target, options: .forReplacing, error: &error) { src, dst in
            do {
                if FileManager.default.fileExists(atPath: dst.path) { try FileManager.default.removeItem(at: dst) }
                try FileManager.default.copyItem(at: src, to: dst)
            } catch { thrown = error }
        }
        if let e = error ?? thrown { throw e }
        try write(JSONEncoder().encode(draft), to: dir.appending(path: "draft.json"))
        try write(JSONEncoder().encode(meeting), to: dir.appending(path: "meeting.json"))
    }

    /// Op files the Mac has applied (up to and including its ack) are this phone's to delete.
    public func pruneOps(through lastOp: String) throws {
        for name in try names(in: phone.appending(path: "ops")) where name.hasSuffix(".json") && name <= lastOp {
            try remove(phone.appending(path: "ops/\(name)"))
        }
    }

    public func pendingRecordings() throws -> [String] { try names(in: phone.appending(path: "recordings")) }
    public func removeRecording(_ id: String) throws { try remove(phone.appending(path: "recordings/\(id)")) }

    // MARK: reading the Mac's folder

    public func manifest() throws -> Manifest? { try readIfPresent(desktop.appending(path: "manifest.json")).map { try JSONDecoder().decode(Manifest.self, from: $0) } }
    public func ack() throws -> Ack? { try readIfPresent(desktop.appending(path: "acks/\(deviceID).json")).map { try JSONDecoder().decode(Ack.self, from: $0) } }

    public struct RecordFile: Hashable, Sendable {
        /// path below desktop/records, e.g. "notes/<id>.json": a stable key for remembering what was read
        public let key: String
        public let url: URL
        public let modified: Date
    }

    /// Record files that are downloaded, in entity order (meeting before notes and segments, so a note exists first).
    /// Files iCloud hasn't downloaded yet (".name.json.icloud") are asked for and turn up on a later pass.
    public func recordFiles() throws -> [RecordFile] {
        let fm = FileManager.default
        var out: [RecordFile] = []
        for entity in try names(in: records).sorted(by: { Self.entityOrder($0) < Self.entityOrder($1) }) {
            let dir = records.appending(path: entity, directoryHint: .isDirectory)
            for name in try names(in: dir) {
                let url = dir.appending(path: name)
                if name.hasPrefix("."), name.hasSuffix(".icloud") {
                    let real = dir.appending(path: String(name.dropFirst().dropLast(".icloud".count)))
                    try? fm.startDownloadingUbiquitousItem(at: real)
                    continue
                }
                guard name.hasSuffix(".json"), !name.hasPrefix(".") else { continue }
                let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
                out.append(RecordFile(key: "\(entity)/\(name)", url: url, modified: modified))
            }
        }
        return out
    }

    public func read(_ file: RecordFile) throws -> RecordChange { try RecordChange.decode(read(file.url)) }

    /// The Mac's action items, a file per meeting (desktop/margin/actions); keys start "margin-actions/"
    public func actionFiles() throws -> [RecordFile] {
        let dir = desktop.appending(path: "margin/actions", directoryHint: .isDirectory)
        var out: [RecordFile] = []
        for name in try names(in: dir) {
            if name.hasPrefix("."), name.hasSuffix(".icloud") {
                try? FileManager.default.startDownloadingUbiquitousItem(at: dir.appending(path: String(name.dropFirst().dropLast(".icloud".count))))
                continue
            }
            guard name.hasSuffix(".json"), !name.hasPrefix(".") else { continue }
            let url = dir.appending(path: name)
            let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
            out.append(RecordFile(key: "margin-actions/\(name)", url: url, modified: modified))
        }
        return out
    }

    public func readActions(_ file: RecordFile) throws -> ActionsRecord { try JSONDecoder().decode(ActionsRecord.self, from: read(file.url)) }

    static func entityOrder(_ entity: String) -> Int { ["meeting": 0, "notes": 1, "segments": 2][entity] ?? 3 }

    // MARK: coordinated file access

    private func write(_ data: Data, to url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var error: NSError?
        var thrown: Error?
        NSFileCoordinator().coordinate(writingItemAt: url, options: .forReplacing, error: &error) { u in
            do { try data.write(to: u, options: .atomic) } catch { thrown = error }
        }
        if let e = error ?? thrown { throw e }
    }

    private func read(_ url: URL) throws -> Data {
        var error: NSError?
        var result: Result<Data, Error> = .failure(CocoaError(.fileReadUnknown))
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &error) { u in
            result = Result { try Data(contentsOf: u) }
        }
        if let error { throw error }
        return try result.get()
    }

    private func readIfPresent(_ url: URL) throws -> Data? {
        FileManager.default.fileExists(atPath: url.path) ? try read(url) : nil
    }

    private func remove(_ url: URL) throws {
        guard FileManager.default.fileExists(atPath: url.path) else { return }
        var error: NSError?
        var thrown: Error?
        NSFileCoordinator().coordinate(writingItemAt: url, options: .forDeleting, error: &error) { u in
            do { try FileManager.default.removeItem(at: u) } catch { thrown = error }
        }
        if let e = error ?? thrown { throw e }
    }

    private func names(in dir: URL) throws -> [String] {
        guard FileManager.default.fileExists(atPath: dir.path) else { return [] }
        return try FileManager.default.contentsOfDirectory(atPath: dir.path).sorted()
    }
}
