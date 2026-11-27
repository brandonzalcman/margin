import Foundation

/// A canonical 44-byte-header WAV: PCM, one channel, 16 kHz, 16-bit, `data` right after `fmt `. This is exactly what
/// Yogurt's phoneWavOk accepts. AVAudioFile and AVAudioRecorder add a FLLR padding chunk, so they can't be used for it.
public final class WAVWriter {
    public static let sampleRate: UInt32 = 16_000
    public let url: URL
    private let handle: FileHandle
    public private(set) var sampleCount = 0

    public init(url: URL) throws {
        self.url = url
        FileManager.default.createFile(atPath: url.path, contents: Self.header(dataBytes: 0))
        handle = try FileHandle(forWritingTo: url)
        try handle.seekToEnd()
    }

    public func append(_ samples: UnsafeBufferPointer<Int16>) throws {
        guard !samples.isEmpty else { return }
        var little = samples.map { $0.littleEndian }
        let data = little.withUnsafeMutableBytes { Data($0) }
        try handle.write(contentsOf: data)
        sampleCount += samples.count
    }

    public func append(_ samples: [Int16]) throws { try samples.withUnsafeBufferPointer { try append($0) } }

    /// Writes the real sizes into the header. The file is complete after this.
    public func finish() throws {
        try handle.seek(toOffset: 0)
        try handle.write(contentsOf: Self.header(dataBytes: UInt32(sampleCount * 2)))
        try handle.synchronize()
        try handle.close()
    }

    public var durationMs: Int64 { Int64(sampleCount) * 1000 / Int64(Self.sampleRate) }

    static func header(dataBytes: UInt32) -> Data {
        var d = Data()
        func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
        func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
        d.append(contentsOf: Array("RIFF".utf8)); u32(36 + dataBytes)
        d.append(contentsOf: Array("WAVE".utf8))
        d.append(contentsOf: Array("fmt ".utf8)); u32(16)
        u16(1) /* PCM */; u16(1) /* mono */; u32(sampleRate); u32(sampleRate * 2) /* byte rate */; u16(2) /* block align */; u16(16)
        d.append(contentsOf: Array("data".utf8)); u32(dataBytes)
        return d
    }
}
