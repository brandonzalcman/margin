// Ask across notes on the iPhone: find the parts of notes that answer a question, then ask the on-device model with
// Yogurt's Ask prompt (apps/desktop/app/src/main/library/prompt.ts), numbered sources and all. The on-device model's
// context is small, so the sources are capped in characters.
import Foundation

public struct AskPart: Hashable, Sendable {
    public let noteID: String
    public let title: String
    public let startedAt: Date
    /// where in the recording; nil for the written notes
    public let atMs: Int64?
    public let text: String
    public init(noteID: String, title: String, startedAt: Date, atMs: Int64?, text: String) {
        self.noteID = noteID; self.title = title; self.startedAt = startedAt; self.atMs = atMs; self.text = text
    }
}

public enum Ask {
    // MARK: parts

    /// A note's searchable parts: its written notes and typed notes (by paragraph) and its transcript (a few lines each).
    public static func parts(noteID: String, title: String, startedAt: Date, written: [String], transcript: [SegmentLine],
                             maxChars: Int = 900) -> [AskPart] {
        var out: [AskPart] = []
        for text in written where !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            for piece in pack(text.components(separatedBy: "\n\n"), maxChars: maxChars, joiner: "\n\n") {
                out.append(AskPart(noteID: noteID, title: title, startedAt: startedAt, atMs: nil, text: piece))
            }
        }
        var lines: [SegmentLine] = [], size = 0
        func flush() {
            guard let first = lines.first else { return }
            out.append(AskPart(noteID: noteID, title: title, startedAt: startedAt, atMs: first.startMs,
                               text: NotePrompts.transcriptText(lines)))
            lines = []; size = 0
        }
        for l in transcript {
            if size + l.text.count > maxChars, !lines.isEmpty { flush() }
            lines.append(l); size += l.text.count + 8
        }
        flush()
        return out
    }

    static func pack(_ pieces: [String], maxChars: Int, joiner: String) -> [String] {
        var out: [String] = [], cur = ""
        for p in pieces.map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) }) where !p.isEmpty {
            if !cur.isEmpty, cur.count + p.count + joiner.count > maxChars { out.append(cur); cur = "" }
            cur = cur.isEmpty ? String(p.prefix(maxChars * 2)) : cur + joiner + p
        }
        if !cur.isEmpty { out.append(cur) }
        return out
    }

    // MARK: ranking

    static let stopwords: Set<String> = ["the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "at", "by", "is", "are", "was", "were", "be", "it", "that", "this", "what", "who", "when", "where", "how", "why", "did", "do", "does", "i", "my", "me", "we", "you", "our", "about", "from", "any", "have", "has", "had", "they", "them", "their", "there", "which", "can", "could", "would", "should", "will", "said", "say", "tell", "all", "so", "if", "not", "no", "up", "out", "as", "but"]

    /// lowercased, accents folded, split on anything not a letter or digit, stopwords out, a light stem
    public static func terms(_ text: String) -> [String] {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
            .split(whereSeparator: { !$0.isLetter && !$0.isNumber })
            .map(String.init)
            .filter { !stopwords.contains($0) }
            .map(stem)
    }

    static func stem(_ w: String) -> String {
        for suffix in ["ing", "ies", "es", "ed", "s"] where w.count > suffix.count + 3 && w.hasSuffix(suffix) {
            return suffix == "ies" ? String(w.dropLast(3)) + "y" : String(w.dropLast(suffix.count))
        }
        return w
    }

    /// The parts that best answer the question, BM25-scored, within `budgetChars`, then grouped by note as Yogurt does
    /// (best note first, its parts in the order they were said). With no word in common, the newest written notes.
    public static func rank(_ parts: [AskPart], question: String, budgetChars: Int = 5_000, limit: Int = 10) -> [AskPart] {
        let q = Set(terms(question))
        let docs = parts.map { terms($0.text + " " + $0.title) }
        let avg = max(1, Double(docs.map(\.count).reduce(0, +)) / Double(max(1, docs.count)))
        var df: [String: Int] = [:]
        for d in docs { for t in Set(d) where q.contains(t) { df[t, default: 0] += 1 } }
        let n = Double(parts.count)
        let k1 = 1.2, b = 0.75
        var scored: [(AskPart, Double)] = []
        for (i, d) in docs.enumerated() {
            var tf: [String: Int] = [:]
            for t in d where q.contains(t) { tf[t, default: 0] += 1 }
            var s = 0.0
            for (t, f) in tf {
                let idf = log(1 + (n - Double(df[t]!) + 0.5) / (Double(df[t]!) + 0.5))
                s += idf * Double(f) * (k1 + 1) / (Double(f) + k1 * (1 - b + b * Double(d.count) / avg))
            }
            if s > 0 { scored.append((parts[i], s)) }
        }
        let picked: [AskPart]
        if scored.isEmpty {
            picked = parts.filter { $0.atMs == nil }.sorted { $0.startedAt > $1.startedAt }
        } else {
            picked = scored.sorted { $0.1 != $1.1 ? $0.1 > $1.1 : $0.0.startedAt > $1.0.startedAt }.map(\.0)
        }
        var out: [AskPart] = [], used = 0
        for p in picked where out.count < limit {
            if used + p.text.count > budgetChars, !out.isEmpty { continue }
            out.append(p); used += p.text.count
        }
        return byNote(out)
    }

    /// Yogurt's byMeeting: notes in the order of their best part, each note's parts in recording order
    public static func byNote(_ parts: [AskPart]) -> [AskPart] {
        var order: [String] = [], groups: [String: [AskPart]] = [:]
        for p in parts {
            if groups[p.noteID] == nil { order.append(p.noteID) }
            groups[p.noteID, default: []].append(p)
        }
        return order.flatMap { groups[$0]!.sorted { ($0.atMs ?? -1) < ($1.atMs ?? -1) } }
    }

    // MARK: prompt (Yogurt's libraryPrompt)

    public static let head = [
        "About you: you are Ask, in Margin, a private notes app running on this iPhone. You answer questions about the person's notes (transcripts, notes, voice notes) and cite them. You can't join calls, browse the web or change settings. Asked about yourself or what you can do, answer briefly from this, not from the notes.",
        "",
        "You answer questions about the person's own meetings and notes. After these instructions come parts of them that were found for the question, grouped by note, each part numbered like [1]: pieces of transcripts, or the notes written afterwards. In a transcript each line starts with who said it: \"You\" is the person asking, a name is someone else, and \"Audio\" is a recording where nobody is identified.",
        "",
        "How to answer:",
        "- Answer in the language the question is written in.",
        "- Use only what is in these parts of their notes. Never make anything up.",
        "- Talk about them the way a colleague would: \"your notes\", or a meeting by its name. Never \"the provided\" anything.",
        "- Asked how something went or what someone thought, give your judgement from what was said: the tone, the outcome, what was agreed, any concerns, the next steps. Cite what it rests on.",
        "- Say their notes don't hold the answer (in a sentence, with no numbers) only when nothing in them is about the question.",
        "- After each fact, put the number of the part it came from in square brackets, like [2]. Use only the numbers given.",
        "- Be brief and direct: a sentence or two, or short \"- \" bullets for a list. **Bold** only the key facts. No headings, no introduction, no closing line.",
        NotePrompts.peopleRule.replacingOccurrences(of: "the person these notes are for", with: "the person asking"),
        "- When asked to write something (an email, a message, a summary), write it in full, ready to use.",
    ].joined(separator: "\n")

    static func day(_ d: Date) -> String {
        d.formatted(.dateTime.weekday(.wide).day().month(.wide).year().locale(Locale(identifier: "en_US")))
    }

    static func clock(_ ms: Int64) -> String {
        let s = Int(ms / 1000)
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }

    /// Instructions for the session; the sources and the question go in the prompt
    public static func prompt(parts: [AskPart], question: String, now: Date = .now, history: [(question: String, answer: String)] = []) -> String {
        var body: [String] = []
        if parts.isEmpty {
            body.append("No notes matched this question.")
        } else {
            let count = Set(parts.map(\.noteID)).count
            body.append("These come from \(count) \(count == 1 ? "note" : "notes").\n")
            for (k, p) in parts.enumerated() {
                if k == 0 || parts[k - 1].noteID != p.noteID { body.append("Note: \(p.title.isEmpty ? "Untitled" : p.title) · \(day(p.startedAt))") }
                body.append("[\(k + 1)] \(p.atMs.map { "\(clock($0)) into the recording" } ?? "the written notes")\n\(p.text)\n")
            }
        }
        var out = ["<notes>", body.joined(separator: "\n"), "</notes>", "", "Today is \(day(now)).",
                   "Answer the question below from these notes, with the numbers of the parts like [1]."]
        if !history.isEmpty {
            out += ["", "Earlier in this chat:"]
            for h in history { out += ["<asked>", h.question, "</asked>", "<answered>", uncited(h.answer), "</answered>"] }
        }
        out += ["", "<question>", question, "</question>"]
        return out.joined(separator: "\n")
    }

    /// The citation numbers an answer used, in order of first use, within 1...count
    public static func citations(in answer: String, count: Int) -> [Int] {
        var seen: [Int] = []
        for m in answer.matches(of: /\[(\d+)\]/) {
            if let n = Int(m.1), (1...max(1, count)).contains(n), !seen.contains(n) { seen.append(n) }
        }
        return seen
    }

    static func uncited(_ answer: String) -> String {
        answer.replacing(/\s*\[\d+\]/, with: "")
    }
}
