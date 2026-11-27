import Foundation
import Testing
@testable import MarginKit

@Suite struct Prompts {
    @Test func enhanceKeepsYogurtsRulesAndAddsTheTemplateLast() {
        let p = NotePrompts.enhance(title: "Site walk", mine: "bay 4 lock", transcript: "Audio: the lock on bay four is broken",
                                    instruction: NoteTemplate.named("site-walk").instruction)
        #expect(p.hasPrefix(NotePrompts.transcriptHead))
        #expect(p.contains("never \"Discussion\", \"Updates\" or \"Topic 1\""))
        #expect(p.contains("<notes>\nbay 4 lock\n</notes>"))
        #expect(p.contains("## Next steps"))
        let template = p.range(of: "one \"## \" section per location")!, rules = p.range(of: "How to write them")!
        #expect(template.lowerBound > rules.lowerBound)
    }

    @Test func defaultMeetingHasNoInstructionAndNoNotesBlockWhenEmpty() {
        let p = NotePrompts.enhance(title: "", mine: "  ", transcript: "Audio: hi")
        #expect(!p.contains("<notes>") && !p.contains("Apply the following instruction"))
        #expect(p.contains("Meeting: Untitled"))
    }

    @Test func transcriptLinesAreLabelledLikeYogurt() {
        let t = NotePrompts.transcriptText([SegmentLine(startMs: 0, endMs: 1, speaker: nil, text: "hi"),
                                            SegmentLine(startMs: 1, endMs: 2, speaker: "me", text: "yo"),
                                            SegmentLine(startMs: 2, endMs: 3, speaker: "Ada", text: "hey")])
        #expect(t == "Audio: hi\nYou: yo\nAda: hey")
    }

    @Test func everyTemplateHasAUniqueIdAndVoiceOnesHaveInstructions() {
        #expect(Set(NoteTemplate.all.map(\.id)).count == NoteTemplate.all.count)
        #expect(NoteTemplate.all.filter { $0.kind == .voice }.allSatisfy { $0.instruction != nil })
        #expect(NoteTemplate.named("nope") == .meeting)
    }
}

@Suite struct AskTests {
    let d1 = Date(timeIntervalSince1970: 1_764_000_000), d2 = Date(timeIntervalSince1970: 1_764_100_000)

    var corpus: [AskPart] {
        Ask.parts(noteID: "a", title: "Docklands site walk", startedAt: d1,
                  written: ["## Bay four\n- Lock on bay four is broken\n\n## Lighting\n- Car park lights out"],
                  transcript: [SegmentLine(startMs: 0, endMs: 1000, text: "starting at the north gate"),
                               SegmentLine(startMs: 65_000, endMs: 66_000, text: "the padlock on bay four is snapped")])
        + Ask.parts(noteID: "b", title: "Acme renewal call", startedAt: d2,
                    written: ["## Pricing for Acme renewal\n- Acme wants 10% off for a two-year term"], transcript: [])
    }

    @Test func termsFoldCaseAccentsAndPlurals() {
        #expect(Ask.terms("The LOCKS on Bay Four, café!") == ["lock", "bay", "four", "cafe"])
    }

    @Test func ranksTheRightNoteFirstAndGroupsItsParts() {
        let r = Ask.rank(corpus, question: "What's broken on bay four?")
        #expect(r.first?.noteID == "a")
        #expect(!r.contains { $0.noteID == "b" })
        let a = r.filter { $0.noteID == "a" }
        #expect(a.map { $0.atMs ?? -1 } == a.map { $0.atMs ?? -1 }.sorted())
        #expect(Ask.rank(corpus, question: "acme pricing").first?.noteID == "b")
    }

    @Test func noWordsInCommonFallsBackToNewestWrittenNotes() {
        let r = Ask.rank(corpus, question: "zzz")
        #expect(r.first?.noteID == "b" && r.allSatisfy { $0.atMs == nil })
    }

    @Test func budgetCapsTheSources() {
        let big = (0..<20).map { AskPart(noteID: "n\($0)", title: "lock \($0)", startedAt: d1, atMs: nil, text: String(repeating: "lock ", count: 200)) }
        let r = Ask.rank(big, question: "lock", budgetChars: 2_500)
        #expect(r.count == 2)
    }

    @Test func promptNumbersPartsUnderTheirNoteAndCitationsParse() {
        let r = Ask.rank(corpus, question: "bay four")
        let p = Ask.prompt(parts: r, question: "bay four?", now: d2, history: [("earlier?", "Yes [1].")])
        #expect(p.contains("Note: Docklands site walk"))
        #expect(p.contains("[1] the written notes"))
        #expect(p.contains("0:00 into the recording"))
        #expect(p.contains("<answered>\nYes.\n</answered>"))
        #expect(Ask.citations(in: "Broken [2], see [1] and [2] and [9].", count: 3) == [2, 1])
    }
}

@Suite struct RetentionTests {
    let ended = Date(timeIntervalSince1970: 1_000_000)
    func f(_ t: Bool, syncs: Bool, mac: Bool) -> AudioRetention.Facts { .init(hasTranscript: t, syncs: syncs, macHasIt: mac, endedAt: ended) }

    @Test func neverDeletesAudioTheMacStillNeeds() {
        for policy in AudioRetention.allCases {
            #expect(!policy.deletes(f(true, syncs: true, mac: false), now: ended.addingTimeInterval(90 * 86_400)))
        }
    }

    @Test func eachPolicy() {
        #expect(AudioRetention.afterMac.deletes(f(false, syncs: true, mac: true)))
        #expect(AudioRetention.afterMac.deletes(f(true, syncs: false, mac: false)))
        #expect(!AudioRetention.afterMac.deletes(f(false, syncs: false, mac: false)))
        #expect(AudioRetention.afterTranscript.deletes(f(true, syncs: false, mac: false)))
        #expect(!AudioRetention.after30Days.deletes(f(true, syncs: false, mac: false), now: ended.addingTimeInterval(86_400)))
        #expect(AudioRetention.after30Days.deletes(f(true, syncs: false, mac: false), now: ended.addingTimeInterval(31 * 86_400)))
        #expect(!AudioRetention.never.deletes(f(true, syncs: true, mac: true)))
        #expect(!AudioRetention.afterMac.deletes(.init(hasTranscript: true, syncs: false, macHasIt: false, endedAt: nil)))
    }
}

@Suite struct NoteTypesForTheMac {
    @Test func uploadsAndOpsCarryTheTypeTheDesktopReads() throws {
        let m = try JSONDecoder().decode(UploadMeeting.self, from: fixture("upload-meeting.json"))
        #expect(m.template?.id == "site-walk" && m.template?.instruction.contains("walk around a site") == true)
        let op = try JSONDecoder().decode(Op.self, from: fixture("op-setTemplate.json"))
        #expect(op.kind == .setTemplate && op.template?.id == "incident-debrief")
        let cleared = try JSONSerialization.jsonObject(with: JSONEncoder().encode(Op.setTemplate("m1", nil))) as! [String: Any]
        #expect(Set(cleared.keys) == ["kind", "meetingId"])
    }

    @Test func aPlainMeetingSendsNothingAndAVoiceNoteSaysWhatItIs() {
        #expect(NoteTemplate.meeting.forMac == nil)
        #expect(NoteTemplate.named("site-walk").forMac?.instruction == NoteTemplate.named("site-walk").instruction)
        let journal = NoteTemplate.named("journal").forMac!
        #expect(journal.instruction.hasPrefix("This is a voice note") && journal.instruction.hasSuffix(NoteTemplate.named("journal").instruction!))
        // the Mac keeps up to 2000 characters (TEMPLATE_MAX)
        #expect(NoteTemplate.all.compactMap(\.forMac).allSatisfy { $0.instruction.count <= 2000 })
    }
}

@Suite struct ActionItems {
    @Test func decodesWhatTheMacPublishesAndWritesWhatItReads() throws {
        let rec = try JSONDecoder().decode(ActionsRecord.self, from: fixture("record-actions.json"))
        let a = try #require(rec.actions.first)
        #expect(a.status == "in_pr" && a.statusLabel == "In PR" && a.prUrl?.hasPrefix("https://") == true && a.atMs == 64_000)
        let fx = try JSONDecoder().decode(Op.self, from: fixture("op-setAction.json"))
        #expect(fx.kind == .setAction && fx.status == "approved" && fx.priority == "high")
        let op = Op.setAction("m1", actionId: "a1", status: "dismissed")
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(op)) as! [String: Any]
        #expect(Set(json.keys) == ["kind", "meetingId", "actionId", "status"])
    }

    @Test func readsActionFilesFromTheMacsFolder() throws {
        let root = try tempDir()
        let dir = root.appending(path: "desktop/margin/actions")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try fixture("record-actions.json").write(to: dir.appending(path: "7d0c2f9e-3f4b-4f0e-9a61-2c1b0a9d8e11.json"))
        let f = ICloudFolder(root: root, deviceID: "iphone-1")
        let files = try f.actionFiles()
        #expect(files.map(\.key) == ["margin-actions/7d0c2f9e-3f4b-4f0e-9a61-2c1b0a9d8e11.json"])
        #expect(try f.readActions(files[0]).actions.count == 1)
        #expect(try f.recordFiles().isEmpty)
    }
}

@Suite struct Summaries {
    @Test func rendersTheSameShapeAsTheMac() {
        let d = SummaryDraft(
            overview: "  A walk of the Docklands site; the bay four padlock needs replacing. ",
            sections: [.init(heading: "Bay four", points: ["- Padlock is snapped", "Padlock is snapped", "Temporary chain fitted"]),
                       .init(heading: "Discussion", points: ["Car park lights out near bay 2"]),
                       .init(heading: "Empty", points: ["  "])],
            decisions: ["Keep the gate locked overnight"],
            openQuestions: [],
            nextSteps: [.init(owner: "You", task: "Order a new padlock", due: "Friday"), .init(owner: "Them", task: "Log the lights", due: "not said"), .init(owner: "Ada", task: " ")])
        #expect(d.markdown == """
            > A walk of the Docklands site; the bay four padlock needs replacing.
            ## Bay four
            - Padlock is snapped
            - Temporary chain fitted
            ## Notes
            - Car park lights out near bay 2
            ## Decisions
            - Keep the gate locked overnight
            ## Next steps
            - **You:** Order a new padlock, by Friday
            - **Someone:** Log the lights
            """)
    }

    @Test func pointsReadAsSentencesAndHeadingsDontRepeatTheTitle() {
        let d = SummaryDraft(overview: "", sections: [.init(heading: "docklands site walk", points: ["app should show **checked** bays"])],
                             decisions: ["Decided: new padlock by Friday", "decided: keep gate locked"],
                             nextSteps: [.init(owner: "You", task: "order the padlock")])
        #expect(d.markdown(title: "Docklands site walk") == """
            ## Notes
            - App should show **checked** bays
            ## Decisions
            - New padlock by Friday
            - Keep gate locked
            ## Next steps
            - **You:** Order the padlock
            """)
    }

    @Test func structuredPromptDropsTheMarkdownShapeButKeepsTheRules() {
        let p = NotePrompts.enhance(title: "Walk", mine: "", transcript: "Audio: hi", structured: true)
        #expect(!p.contains("The shape, with made-up placeholders") && p.contains("Fill in the fields"))
        #expect(p.contains("never \"Discussion\""))
        #expect(NotePrompts.enhance(title: "Walk", mine: "", transcript: "Audio: hi") .contains("The shape, with made-up placeholders"))
    }
}
