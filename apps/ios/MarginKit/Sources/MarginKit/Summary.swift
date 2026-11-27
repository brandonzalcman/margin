import Foundation

/// Structured notes, as the on-device model fills them in (guided generation), rendered the same way every time.
/// The Markdown matches Yogurt's notes on the Mac (`## ` topics, `## Next steps` as `**Name:** task, by when`), with an
/// overview first as a `> ` lead.
public struct SummaryDraft: Codable, Hashable, Sendable {
    public struct Section: Codable, Hashable, Sendable {
        public var heading: String
        public var points: [String]
        public init(heading: String, points: [String]) { self.heading = heading; self.points = points }
    }
    public struct Step: Codable, Hashable, Sendable {
        public var owner: String
        public var task: String
        public var due: String
        public init(owner: String, task: String, due: String = "") { self.owner = owner; self.task = task; self.due = due }
    }

    public var overview: String
    public var sections: [Section]
    public var decisions: [String]
    public var openQuestions: [String]
    public var nextSteps: [Step]

    public init(overview: String, sections: [Section], decisions: [String] = [], openQuestions: [String] = [], nextSteps: [Step] = []) {
        self.overview = overview; self.sections = sections; self.decisions = decisions; self.openQuestions = openQuestions; self.nextSteps = nextSteps
    }

    /// headings a model reaches for that say nothing about the topic
    static let vague: Set<String> = ["discussion", "updates", "update", "topic", "topics", "general", "misc", "miscellaneous", "other", "notes", "summary", "overview"]

    public var markdown: String { markdown(title: nil) }

    /// `title`: the note's, so a section that only repeats it is folded into "Notes"
    public func markdown(title: String?) -> String {
        func clean(_ s: String) -> String {
            s.trimmingCharacters(in: .whitespacesAndNewlines)
                .replacingOccurrences(of: #"^([-*•]\s+|#+\s+)"#, with: "", options: .regularExpression)
        }
        /// a point reads as a sentence: capital first letter (a word in bold keeps its marks)
        func sentence(_ s: String) -> String {
            guard let i = s.firstIndex(where: { $0.isLetter }), s[i].isLowercase else { return s }
            return s.replacingCharacters(in: i...i, with: s[i].uppercased())
        }
        func unique(_ xs: [String]) -> [String] {
            var seen = Set<String>()
            return xs.map(clean).map(sentence).filter { !$0.isEmpty && seen.insert($0.lowercased()).inserted }
        }
        let repeatsTitle = { (h: String) in title.map { h.caseInsensitiveCompare($0.trimmingCharacters(in: .whitespaces)) == .orderedSame } ?? false }
        var out: [String] = []
        let lead = clean(overview)
        if !lead.isEmpty { out.append("> \(lead)") }
        for s in sections {
            let points = unique(s.points)
            guard !points.isEmpty else { continue }
            let h = clean(s.heading)
            out.append("## \(h.isEmpty || Self.vague.contains(h.lowercased()) || repeatsTitle(h) ? "Notes" : sentence(h))")
            out += points.map { "- \($0)" }
        }
        // under "Decisions", "Decided:" says it twice
        let decisions = unique(decisions.map { $0.replacingOccurrences(of: #"^\s*decided:\s*"#, with: "", options: [.regularExpression, .caseInsensitive]) })
        if !decisions.isEmpty { out.append("## Decisions"); out += decisions.map { "- \($0)" } }
        let questions = unique(openQuestions)
        if !questions.isEmpty { out.append("## Open questions"); out += questions.map { "- \($0)" } }
        let steps = nextSteps.filter { !clean($0.task).isEmpty }
        if !steps.isEmpty {
            out.append("## Next steps")
            for s in steps {
                let owner = clean(s.owner).replacingOccurrences(of: "*", with: "")
                let due = clean(s.due)
                let when = due.isEmpty || ["none", "n/a", "not said", "unknown"].contains(due.lowercased()) ? "" : ", by \(due)"
                out.append("- **\(owner.isEmpty || owner.lowercased() == "them" ? "Someone" : owner):** \(sentence(clean(s.task)))\(when)")
            }
        }
        return out.joined(separator: "\n")
    }
}
