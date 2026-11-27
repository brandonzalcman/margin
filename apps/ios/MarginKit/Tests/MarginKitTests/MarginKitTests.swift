import Foundation
import Testing
@testable import MarginKit

/// packages/sync-fixtures, shared with the desktop tests (apps/desktop/app/test/marginIcloud.test.ts)
let fixtures: URL = {
    var u = URL(filePath: #filePath)
    for _ in 0..<6 { u.deleteLastPathComponent() }
    return u.appending(path: "packages/sync-fixtures")
}()
func fixture(_ name: String) throws -> Data { try Data(contentsOf: fixtures.appending(path: name)) }

func tempDir() throws -> URL {
    let u = FileManager.default.temporaryDirectory.appending(path: "marginkit-\(UUID().uuidString)", directoryHint: .isDirectory)
    try FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
    return u
}

@Suite struct Format {
    @Test func notesHashMatchesDesktop() throws {
        struct Vector: Decodable { var text: String; var hash: String }
        let vectors = try JSONDecoder().decode([Vector].self, from: fixture("notes-hash.json"))
        #expect(vectors.count == 5)
        for v in vectors { #expect(NotesHash.of(v.text) == v.hash, "\(v.text)") }
    }

    @Test func decodesEveryRecordFixture() throws {
        guard case .meeting(let m) = try RecordChange.decode(fixture("record-meeting.json")) else { Issue.record("meeting"); return }
        #expect(m.title == "Site walk, Docklands" && m.app == nil && m.attendees.first?.email == "ada@example.com")
        guard case .notes(let n) = try RecordChange.decode(fixture("record-notes.json")) else { Issue.record("notes"); return }
        #expect(n.mineHash == NotesHash.of(n.mine))
        guard case .segments(let s) = try RecordChange.decode(fixture("record-segments.json")) else { Issue.record("segments"); return }
        #expect(s.oneMic && s.segments.first?.speaker == nil)
        #expect(try RecordChange.decode(fixture("record-deleted.json")) == .deleted(entity: "meeting", id: "0b6f1a2c-0000-4000-8000-000000000000"))
        #expect(try JSONDecoder().decode(Manifest.self, from: fixture("manifest.json")).cursor == 42)
    }

    @Test func encodesWhatTheDesktopExpects() throws {
        let op = try JSONDecoder().decode(Op.self, from: fixture("op-setMine.json"))
        #expect(op == .setMine("7d0c2f9e-3f4b-4f0e-9a61-2c1b0a9d8e11", text: "- call Ada back\n- send quote", baseHash: NotesHash.of("")))
        // optionals left out, not null: the desktop's validator rejects a null folderId
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(Op.rename("m1", title: "New"))) as! [String: Any]
        #expect(Set(json.keys) == ["kind", "meetingId", "title"])
        #expect(try JSONDecoder().decode(UploadMeeting.self, from: fixture("upload-meeting.json")).titleSource == .typed)
        #expect(try JSONDecoder().decode(PhoneDraft.self, from: fixture("draft.json")).transcript.count == 2)
    }
}

@Suite struct WAV {
    @Test func canonicalHeaderYogurtAccepts() throws {
        let url = try tempDir().appending(path: "a.wav")
        let w = try WAVWriter(url: url)
        try w.append([Int16](repeating: 1000, count: 16_000))
        try w.append([Int16](repeating: -1000, count: 8_000))
        try w.finish()
        #expect(w.durationMs == 1500)
        let d = try Data(contentsOf: url)
        func u16(_ o: Int) -> UInt16 { UInt16(d[o]) | UInt16(d[o + 1]) << 8 }
        func u32(_ o: Int) -> UInt32 { UInt32(u16(o)) | UInt32(u16(o + 2)) << 16 }
        func ascii(_ o: Int) -> String { String(decoding: d[o..<o + 4], as: UTF8.self) }
        // the same checks as phoneWavOk in apps/desktop/app/src/main/companion/phoneImport.ts
        #expect(ascii(0) == "RIFF" && ascii(8) == "WAVE" && ascii(12) == "fmt " && ascii(36) == "data")
        #expect(u16(20) == 1 && u16(22) == 1 && u32(24) == 16_000 && u16(34) == 16)
        #expect(u32(40) == 48_000 && d.count == 44 + 48_000 && u32(4) == 36 + 48_000)
    }
}

@Suite struct Folder {
    @Test func phoneWritesOnlyItsOwnFolderAndMeetingJsonLast() throws {
        let root = try tempDir()
        let f = ICloudFolder(root: root, deviceID: "iphone-1")
        try f.writeDevice(name: "Test iPhone")
        let audio = root.appending(path: "local.wav")
        let w = try WAVWriter(url: audio); try w.append([0, 1, 2]); try w.finish()
        let meeting = try JSONDecoder().decode(UploadMeeting.self, from: fixture("upload-meeting.json"))
        try f.writeRecording(meeting, draft: PhoneDraft(myNotes: "x", transcript: []), audio: audio)
        let dir = root.appending(path: "phones/iphone-1/recordings/\(meeting.id)")
        for name in ["audio.wav", "draft.json", "meeting.json"] { #expect(FileManager.default.fileExists(atPath: dir.appending(path: name).path)) }
        func modified(_ n: String) throws -> Date { try dir.appending(path: n).resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate! }
        #expect(try modified("meeting.json") >= modified("draft.json"))
        #expect(try f.pendingRecordings() == [meeting.id])
        #expect(!FileManager.default.fileExists(atPath: root.appending(path: "desktop").path))
    }

    @Test func opsSortByTimeAndPruneThroughTheAck() throws {
        let root = try tempDir()
        let f = ICloudFolder(root: root, deviceID: "iphone-1")
        let a = try f.writeOp(.rename("m", title: "1"), now: Date(epochMs: 1_000))
        let b = try f.writeOp(.rename("m", title: "2"), now: Date(epochMs: 2_000))
        #expect(a < b && a.hasPrefix("0000000001000-"))
        #expect(a.wholeMatch(of: /\d{13}-[\w-]{1,64}\.json/) != nil)
        try f.pruneOps(through: a)
        let left = try FileManager.default.contentsOfDirectory(atPath: root.appending(path: "phones/iphone-1/ops").path)
        #expect(left == [b])
    }

    @Test func readsDesktopRecordsMeetingFirstAndSkipsPlaceholders() throws {
        let root = try tempDir()
        let rec = root.appending(path: "desktop/records")
        for (entity, file) in [("segments", "record-segments.json"), ("notes", "record-notes.json"), ("meeting", "record-meeting.json")] {
            try FileManager.default.createDirectory(at: rec.appending(path: entity), withIntermediateDirectories: true)
            try fixture(file).write(to: rec.appending(path: "\(entity)/7d0c2f9e-3f4b-4f0e-9a61-2c1b0a9d8e11.json"))
        }
        try Data().write(to: rec.appending(path: "notes/.other.json.icloud"))
        try FileManager.default.createDirectory(at: root.appending(path: "desktop/acks"), withIntermediateDirectories: true)
        try Data(#"{"lastOp":"0000000001000-a.json","at":5}"#.utf8).write(to: root.appending(path: "desktop/acks/iphone-1.json"))
        let f = ICloudFolder(root: root, deviceID: "iphone-1")
        let files = try f.recordFiles()
        #expect(files.map { $0.key.split(separator: "/").first! } == ["meeting", "notes", "segments"])
        guard case .meeting = try f.read(files[0]) else { Issue.record("first is the meeting"); return }
        #expect(try f.ack()?.lastOp == "0000000001000-a.json")
        #expect(try f.manifest() == nil)
    }
}
