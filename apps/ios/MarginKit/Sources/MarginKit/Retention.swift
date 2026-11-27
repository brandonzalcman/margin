import Foundation

/// When a recording's audio is deleted from the iPhone. The transcript and notes stay; only the audio goes.
public enum AudioRetention: String, CaseIterable, Identifiable, Sendable {
    /// once the Mac has made the meeting (it keeps its own copy), or once transcribed for a note that never syncs
    case afterMac
    /// once there is a transcript on this phone (and, for a synced note, the Mac has it)
    case afterTranscript
    case after30Days
    case never

    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .afterMac: "Once your Mac has it"
        case .afterTranscript: "Once transcribed"
        case .after30Days: "After 30 days"
        case .never: "Never"
        }
    }

    public struct Facts: Sendable {
        public var hasTranscript: Bool
        /// the note is meant to reach the Mac (sync on, not kept on this iPhone)
        public var syncs: Bool
        public var macHasIt: Bool
        public var endedAt: Date?
        public init(hasTranscript: Bool, syncs: Bool, macHasIt: Bool, endedAt: Date?) {
            self.hasTranscript = hasTranscript; self.syncs = syncs; self.macHasIt = macHasIt; self.endedAt = endedAt
        }
    }

    /// Audio meant for the Mac is never deleted before the Mac has it, whatever the setting.
    public func deletes(_ f: Facts, now: Date = .now) -> Bool {
        guard let ended = f.endedAt else { return false }
        if f.syncs && !f.macHasIt { return false }
        switch self {
        case .never: return false
        case .afterMac: return f.syncs ? f.macHasIt : f.hasTranscript
        case .afterTranscript: return f.hasTranscript || f.macHasIt
        case .after30Days: return now.timeIntervalSince(ended) > 30 * 86_400
        }
    }
}
