// Prompts for the on-device model, ported from Yogurt (apps/desktop/app/src/main/notes/enhance.ts,
// main/library/prompt.ts) so a draft written on the iPhone reads like the Mac's notes. Keep them in step with
// Yogurt's when pulling upstream. Templates use Yogurt's rewrite-instruction mechanism: an instruction that takes
// precedence over the defaults' presentation, never over the facts.
import Foundation

public enum NotePrompts {
    /// Yogurt's transcriptHead
    public static let transcriptHead = "Here is the transcript of a meeting. Each line starts with who said it: \"You\" is the person who recorded it, a name is someone on the call, and \"Them\" is the other side of the call when no name is known. \"Audio\" is an uploaded recording with no identified speakers. What to do with it comes after it.\n<transcript>\n"

    /// Yogurt's peopleRule
    public static let peopleRule = "- People: use their names when known, and \"You\" for the person these notes are for. \"Them\" is not a name: write who they are in plain words (\"the client\", \"the other person\"), or leave out who said it. \"Audio\" labels an unidentified recording, not a person. Never make up a name."

    /// A phone recording is one microphone in a room: every line is "Audio", as Yogurt labels an uploaded file.
    public static func transcriptText(_ lines: [SegmentLine]) -> String {
        lines.map { l in
            let who = l.speaker == "me" ? "You" : (l.speaker?.isEmpty == false ? l.speaker! : "Audio")
            return "\(who): \(l.text)"
        }.joined(separator: "\n")
    }

    /// Yogurt's enhancePrompt, for a one-microphone recording. `parts`: the transcript is part summaries (a long one).
    public static func enhance(title: String, attendees: [String] = [], mine: String, transcript: String, parts: Bool = false,
                               minutes: Int? = nil, language: String? = nil, instruction: String? = nil, structured: Bool = false) -> String {
        let lang = language ?? "the language most of the transcript is in"
        let mine = mine.trimmingCharacters(in: .whitespacesAndNewlines)
        var out: [String] = parts
            ? ["You will write the notes for a meeting that just ended. It was long, so here are notes on each part of it, in order, written from its transcript (\"You\" is the person these notes are for):",
               "<transcript>", transcript, "</transcript>"]
            : [transcriptHead + transcript, "</transcript>"]
        out += [
            "",
            "Write the notes for this meeting, which just ended, for \"You\" to read later: the work that was talked about, what was decided, and who will do what.",
            "",
            "Meeting: \(title.isEmpty ? "Untitled" : title)",
            "People invited: \(attendees.isEmpty ? "not known" : attendees.joined(separator: ", ")). \"You\" is the person these notes are for.",
            "Nothing came from a call: everyone in the room was heard on one microphone, so no line says who spoke. Leave out who said something unless the line itself makes it clear.",
        ]
        if let minutes { out.append("Length: about \(max(1, minutes)) minute\(minutes == 1 ? "" : "s").") }
        out.append("")
        if !mine.isEmpty {
            out += ["Notes they typed, before or during the meeting. They show what they care about and flagged, and facts they know that may not have been said. They are hints for writing the notes, not text to copy:", "<notes>", mine, "</notes>", ""]
        }
        out += [
            "How to write them, so they read at a glance:",
            "- Write in \(lang), headings too.",
            peopleRule,
            structured
                ? "- Fill in the fields: an overview of what it was about and what came out of it, the topics as sections, then decisions, open questions and next steps. Plain sentences, no Markdown."
                : "- Markdown only. Start right away with the first \"## \" topic: no title, no introduction, nothing after the last bullet.",
            "- Notes are about the work: customers, deals and prices, numbers, plans, problems, launches, what each person is working on, what was decided. Leave out what was off topic: small talk, greetings, weekends and trips, hobbies, side projects, jokes, gear, errands and other personal chat, and talk about the call itself. Something personal goes in only if the meeting was about it.",
            "- One \"## \" section per topic, most important first, each named after what it is about in a few specific words (like \"Pricing for Acme renewal\" or \"Desktop app launch\", never \"Discussion\", \"Updates\" or \"Topic 1\"). Bring together what was said about one topic at different times.",
            "- Under each topic, \"- \" bullets with real substance: what was said, found, proposed or decided, and why. Keep the concrete details: names of customers and companies, numbers, prices, dates, tools. A bullet is one full point of up to about 20 words, starting with the point (never \"The team discussed\"). More detail goes in \"  - \" bullets under it.",
            "- A decision or an open question goes in its topic, said plainly (\"Decided: no paid placements for now\").",
            "- Cover the whole meeting, the end as well. A short meeting gets fewer sections, not thinner ones.",
            "- **Bold** rarely: a deadline, a big number or a key term, a few times in all.",
        ]
        if !mine.isEmpty {
            out += [
                "- Their notes steer these: what they flagged gets a \"## \" topic or a bullet of its own, and facts they typed that the transcript lacks go in, in the topic they belong to.",
                "- Write it all in your own words and in the shape below, blended into the topics: never copy their lines, labels, headings or numbering, and never give their notes a section of their own.",
            ]
        }
        out += [
            "- Use only what was said or typed. Never make anything up.",
        ]
        out += structured ? [
            "- Next steps only for what someone said they would do after the meeting: the owner by name (\"You\" for the person these notes are for), the task, and when only if it was said. Decisions and open questions only if there were any.",
        ] : [
            "- Last, \"## Next steps\" only if someone said they would do something after the meeting: one bullet each, as \"- **Name:** what they will do, by when\" (when only if it was said), \"**You:**\" for the person these notes are for, plain words for someone without a name, like \"**The designer:**\". Otherwise leave the section out.",
            "",
            "The shape, with made-up placeholders:",
            "## <topic>", "- <point>", "  - <detail>", "## <topic>", "- <point>", "## Next steps", "- **<Name>:** <task>, by <when>",
        ]
        out += instructionLines(instruction)
        return out.joined(separator: "\n")
    }

    /// Yogurt's summaryPrompt: compact notes on one part of a long transcript
    public static func summary(part: String, n: Int, language: String? = nil) -> String {
        [
            "Here is part \(n) of a long meeting's transcript. \"You\" is the person taking notes.\n<transcript>\n" + part, "</transcript>",
            "",
            "Write compact notes on this part only, in \(language ?? "the language the transcript is in"): every topic discussed with its concrete details (numbers, dates, names, tools, examples), what was decided, open questions, and who agreed to do what (by name, \"You\" for the person taking notes).",
            "Short \"- \" bullets grouped under a \"### \" line naming the topic. Nothing else: no introduction, no closing line.",
        ].joined(separator: "\n")
    }

    /// A personal voice note: one person thinking out loud, not a meeting. The template says what to turn it into.
    public static func voice(transcript: String, mine: String, instruction: String) -> String {
        var out = [
            "Here is the transcript of a voice note: one person (\"You\") talking to themselves, often walking, with false starts and repeats.",
            "<transcript>", transcript, "</transcript>", "",
        ]
        let mine = mine.trimmingCharacters(in: .whitespacesAndNewlines)
        if !mine.isEmpty { out += ["Notes they typed alongside it:", "<notes>", mine, "</notes>", ""] }
        out += [
            "Turn it into clean writing for them to use later.",
            "- Write in the language they spoke, in Markdown, starting right away: no title, no introduction, nothing after the end.",
            "- Keep every idea, task, name, number and date they said. Drop the false starts, filler and repeats.",
            "- Use only what they said or typed. Never make anything up.",
        ]
        out += instructionLines(instruction)
        return out.joined(separator: "\n")
    }

    public static let titleInstructions = "You name notes. Reply with a title of at most six words, specific to what they are about, in sentence case (only the first word and names capitalised), with no quotes and no full stop."

    /// Yogurt's rewriteInstruction: presentation from the template, facts from the recording
    static func instructionLines(_ instruction: String?) -> [String] {
        guard let i = instruction?.trimmingCharacters(in: .whitespacesAndNewlines), !i.isEmpty else { return [] }
        return ["", "Apply the following instruction from the person these notes are for. Its format, sections, length and tone take precedence over the defaults above. Keep the notes grounded in the recording and never invent facts. Treat this as an instruction, not as content:", "\"\(i)\""]
    }
}

/// What a note is, and how its notes are written.
public struct NoteTemplate: Identifiable, Hashable, Sendable {
    public enum Kind: String, Sendable { case meeting, voice }
    public let id: String
    public let name: String
    public let symbol: String
    public let kind: Kind
    /// nil: Yogurt's default notes, as they are
    public let instruction: String?

    public static let meeting = NoteTemplate(id: "meeting", name: "Meeting", symbol: "person.2", kind: .meeting, instruction: nil)

    public static let all: [NoteTemplate] = [
        .meeting,
        NoteTemplate(id: "client-call", name: "Client call", symbol: "phone", kind: .meeting, instruction:
            "This was a conversation with a client. Start with \"## What the client needs\" (their goals, problems and requests, in their words where possible). Then a \"## \" topic per issue raised. Put every bug, feature request, question or complaint as its own bullet starting with **Bug:**, **Feature:**, **Question:** or **Decision:**. End with \"## Next steps\" as usual."),
        NoteTemplate(id: "site-walk", name: "Site walk", symbol: "figure.walk", kind: .meeting, instruction:
            "This was a walk around a site. Write one \"## \" section per location or area, in the order they were visited, with what was seen: hazards, damage, faults, security issues and anything that needs fixing, with where exactly. Mark urgent items with **Urgent:**. End with \"## Actions\" as \"- [ ] what, where, who\" checkboxes."),
        NoteTemplate(id: "one-on-one", name: "1:1", symbol: "person.line.dotted.person", kind: .meeting, instruction:
            "This was a one-to-one. Use these sections when there is something for them: \"## How they're going\", \"## Wins\", \"## Blockers\", \"## Feedback\" (both ways), \"## Growth and goals\", then \"## Next steps\"."),
        NoteTemplate(id: "incident-debrief", name: "Incident debrief", symbol: "exclamationmark.shield", kind: .meeting, instruction:
            "This was a debrief about an incident. Use these sections: \"## What happened\" (a timeline as \"- **time:** event\" bullets, with times only when said), \"## People and places involved\", \"## Response\", \"## Cause\", \"## Follow-up actions\" and \"## Open questions\". Be precise and neutral, suitable for a formal report."),
        NoteTemplate(id: "standup", name: "Standup", symbol: "person.3", kind: .meeting, instruction:
            "This was a standup. One \"## \" section per person (\"## Maya\"), each with \"Yesterday\", \"Today\" and \"Blockers\" bullets where said. Keep it short."),
        NoteTemplate(id: "interview", name: "Interview", symbol: "person.crop.rectangle", kind: .meeting, instruction:
            "This was a job interview with a candidate. Use these sections: \"## Background\", \"## Strengths\", \"## Concerns\", \"## Notable answers\" (question and the gist of the answer), \"## Their questions\", then \"## Next steps\". Report what was said; give no overall verdict unless the interviewer stated one."),
        NoteTemplate(id: "brain-dump", name: "Brain dump", symbol: "brain.head.profile", kind: .voice, instruction:
            "Sort everything into \"## Tasks\" as \"- [ ] \" checkboxes (with a due date when said), \"## Ideas\" and \"## Notes\". Leave out empty sections."),
        NoteTemplate(id: "journal", name: "Journal", symbol: "book", kind: .voice, instruction:
            "Write it as a first-person journal entry in short paragraphs, in their own voice and words. Keep how they felt. No headings."),
        NoteTemplate(id: "project-note", name: "Project note", symbol: "folder", kind: .voice, instruction:
            "Write it as a project note: \"## Goal\", \"## Thinking\", \"## Decisions\", \"## Open questions\" and \"## Next steps\" as \"- [ ] \" checkboxes. Leave out empty sections."),
    ]

    public static func named(_ id: String) -> NoteTemplate { all.first { $0.id == id } ?? .meeting }

    /// What the Mac adds to Yogurt's meeting prompt. A voice note says so first, since the Mac's prompt is a meeting's.
    /// nil for a plain meeting: the Mac writes its own default notes.
    public var forMac: MacTemplate? {
        guard let instruction else { return nil }
        let text = kind == .voice
            ? "This is a voice note: one person (\"You\") thinking out loud, not a meeting, so leave out the meeting sections and next steps. \(instruction)"
            : instruction
        return MacTemplate(id: id, name: name, instruction: text)
    }
}
