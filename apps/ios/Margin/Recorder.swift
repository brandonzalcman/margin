import AVFoundation
import MarginKit
import Observation

/// In-person capture: the mic, converted as it comes in to the 16 kHz mono WAV that the Mac's whisper takes as is.
@Observable
final class Recorder {
    private(set) var isRecording = false
    private(set) var isPaused = false
    private(set) var level: Float = 0
    private(set) var elapsed: TimeInterval = 0

    private let engine = AVAudioEngine()
    private var sink: AudioSink?
    private var meter: Timer?

    func start(to url: URL) throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.record, mode: .default)
        try session.setActive(true)
        let input = engine.inputNode
        let sink = try AudioSink(url: url, input: input.outputFormat(forBus: 0))
        sink.install(on: input)
        engine.prepare()
        try engine.start()
        self.sink = sink
        isRecording = true
        isPaused = false
        meter = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, let sink = self.sink else { return }
                self.level = sink.level
                self.elapsed = sink.seconds
            }
        }
    }

    /// Pause keeps the file open; nothing is written until resume (the plan's "pause note-taking without hanging up")
    func setPaused(_ paused: Bool) {
        sink?.paused = paused
        isPaused = paused
    }

    /// Stops and finishes the file; returns its length in ms
    @discardableResult
    func stop() throws -> Int64 {
        meter?.invalidate()
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        defer { sink = nil; isRecording = false; isPaused = false; level = 0 }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        return try sink?.finish() ?? 0
    }
}

/// Runs on the audio thread, so it is kept off the main actor; its few shared fields are behind a lock.
nonisolated final class AudioSink: @unchecked Sendable {
    private let writer: WAVWriter
    private let converter: AVAudioConverter
    private let outFormat: AVAudioFormat
    private let inFormat: AVAudioFormat
    private let lock = NSLock()
    private var _paused = false
    private var _level: Float = 0

    init(url: URL, input: AVAudioFormat) throws {
        guard let out = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: Double(WAVWriter.sampleRate), channels: 1, interleaved: true),
              let conv = AVAudioConverter(from: input, to: out) else { throw CocoaError(.featureUnsupported) }
        writer = try WAVWriter(url: url)
        converter = conv
        outFormat = out
        inFormat = input
    }

    var paused: Bool {
        get { lock.withLock { _paused } }
        set { lock.withLock { _paused = newValue } }
    }
    var level: Float { lock.withLock { _level } }
    var seconds: TimeInterval { lock.withLock { Double(writer.sampleCount) / Double(WAVWriter.sampleRate) } }

    func install(on input: AVAudioInputNode) {
        input.installTap(onBus: 0, bufferSize: 4096, format: inFormat) { [self] buffer, _ in handle(buffer) }
    }

    private func handle(_ buffer: AVAudioPCMBuffer) {
        if paused { lock.withLock { _level = 0 }; return }
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * outFormat.sampleRate / inFormat.sampleRate) + 64
        guard let out = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: capacity) else { return }
        var fed = false
        var error: NSError?
        converter.convert(to: out, error: &error) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return buffer
        }
        guard error == nil, let samples = out.int16ChannelData?[0], out.frameLength > 0 else { return }
        let frames = UnsafeBufferPointer(start: samples, count: Int(out.frameLength))
        var peak: Int16 = 0
        for s in frames { peak = max(peak, s == .min ? .max : abs(s)) }
        lock.withLock {
            try? writer.append(frames)
            _level = Float(peak) / Float(Int16.max)
        }
    }

    func finish() throws -> Int64 {
        try lock.withLock {
            try writer.finish()
            return writer.durationMs
        }
    }
}
