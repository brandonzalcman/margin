import ActivityKit
import AppIntents
import Foundation
import MarginKit
import Observation
import SwiftData

/// The one recording in progress, wherever it was started from: the Record button, a Shortcut, the Action Button,
/// Control Center, or the Live Activity's buttons.
@MainActor
@Observable
final class Capture {
    let recorder = Recorder()
    /// the note being recorded; the recording screen is shown while this is set
    var note: Note?
    var error: String?

    private var context: ModelContext?
    private var sync: SyncEngine?
    private var activity: Activity<RecordingAttributes>?

    func configure(context: ModelContext, sync: SyncEngine) {
        self.context = context
        self.sync = sync
        CaptureBridge.handle = { [weak self] action in await self?.handle(action) }
    }

    func handle(_ action: CaptureAction) async {
        switch action {
        case .start(let id): await start(template: NoteTemplate.named(id))
        case .pause: setPaused(true)
        case .resume: setPaused(false)
        case .stop: stop()
        }
    }

    func start(template: NoteTemplate) async {
        guard note == nil, let context else { return }
        let now = Date.now
        let n = Note(title: template.kind == .voice ? "\(template.name), \(now.formatted(date: .omitted, time: .shortened))" : Note.defaultTitle(now),
                     startedAt: now)
        n.templateID = template.id
        n.audioFile = "\(n.id).wav"
        context.insert(n)
        note = n
        error = nil
        guard await AVAudioApplicationPermission.ask() else {
            error = "Margin needs the microphone. Turn it on in Settings → Margin."
            return
        }
        do {
            try recorder.start(to: n.audioURL!)
            startActivity(n, template: template)
        } catch {
            self.error = "Couldn't start the microphone: \(error.localizedDescription)"
        }
    }

    func setPaused(_ paused: Bool) {
        guard recorder.isRecording else { return }
        recorder.setPaused(paused)
        updateActivity()
    }

    /// Ends the recording; transcription and notes follow in the background.
    func stop() {
        guard let n = note else { return }
        let wasRecording = recorder.isRecording
        if wasRecording { do { try recorder.stop() } catch { self.error = error.localizedDescription } }
        endActivity()
        note = nil
        guard wasRecording else {
            // the microphone never started: nothing was recorded
            context?.delete(n)
            try? context?.save()
            return
        }
        n.endedAt = .now
        n.status = .transcribing
        try? context?.save()
        if let sync { Task { await Pipeline.process(n, sync: sync) } }
    }

    // MARK: Live Activity

    private func state() -> RecordingAttributes.ContentState {
        let seconds = recorder.elapsed
        return .init(countingFrom: Date.now.addingTimeInterval(-seconds), pausedSeconds: recorder.isPaused ? seconds : nil)
    }

    private func startActivity(_ n: Note, template: NoteTemplate) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let attributes = RecordingAttributes(noteID: n.id, title: template.kind == .voice ? template.name : "Recording", symbol: template.symbol)
        activity = try? Activity.request(attributes: attributes, content: .init(state: state(), staleDate: nil))
    }

    private func updateActivity() {
        guard let activity else { return }
        let content = ActivityContent(state: state(), staleDate: nil)
        Task { await activity.update(content) }
    }

    private func endActivity() {
        guard let activity else { return }
        self.activity = nil
        Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
}

import AVFoundation

enum AVAudioApplicationPermission {
    static func ask() async -> Bool { await AVAudioApplication.requestRecordPermission() }
}

/// Siri, Spotlight, the Shortcuts app and the Action Button list these.
struct MarginShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: StartRecordingIntent(), phrases: ["Start a recording in \(.applicationName)", "Record a meeting in \(.applicationName)"],
                    shortTitle: "Start Recording", systemImageName: "record.circle")
        AppShortcut(intent: StartVoiceNoteIntent(), phrases: ["Record a voice note in \(.applicationName)", "Brain dump in \(.applicationName)"],
                    shortTitle: "Voice Note", systemImageName: "waveform")
    }
}
