// Margin, hybrid meetings: the speaker model over a meeting's mic audio (16 kHz mono). It finds each voice and where it
// speaks (pyannote segmentation + WeSpeaker voiceprints, clustered by sherpa-onnx), then one voiceprint and a loudness
// per voice. No number of voices is set: the clustering decides from the audio. Runs in the voices worker, never on the
// main thread.
import { createRequire } from 'node:module'
import type { Cluster, DiarSeg } from './voiceLabels'

export type VoiceModels = { segmentation: string; embedding: string }
export type FoundVoices = { segs: DiarSeg[]; clusters: Cluster[] }

const RATE = 16000
/** voiceprints from at most this much of each voice's speech (more says nothing new, and costs time) */
const PRINT_S = 90
/** stretches shorter than this make poor voiceprints */
const PRINT_MIN_S = 1

// sherpa-onnx-node is a native module with no types of its own
type Sherpa = {
  OfflineSpeakerDiarization: new (c: object) => { process(samples: Float32Array): Array<{ start: number; end: number; speaker: number }> }
  SpeakerEmbeddingExtractor: new (c: object) => { createStream(): { acceptWaveform(w: { samples: Float32Array; sampleRate: number }): void; inputFinished(): void }; compute(s: unknown, enableExternalBuffer?: boolean): Float32Array }
}
let sherpa: Sherpa | undefined
const load = (): Sherpa => (sherpa ??= createRequire(import.meta.url)('sherpa-onnx-node') as Sherpa)

/** fine on purpose: voices that sound alike stay apart here, and the same voice split in two is joined after by its
 * voiceprint (voiceLabels mergeAlike). Tested: five voices at 0.5 came out as two; at 0.2 as five (and one split in two). */
export const CLUSTER_THRESHOLD = 0.2

export function findVoices(samples: Float32Array, models: VoiceModels, threads = 2, threshold = CLUSTER_THRESHOLD): FoundVoices {
  const s = load()
  const diar = new s.OfflineSpeakerDiarization({
    segmentation: { pyannote: { model: models.segmentation }, numThreads: threads },
    embedding: { model: models.embedding, numThreads: threads },
    // -1: as many voices as there are, never a set number; the threshold splits them (lower makes more)
    clustering: { numClusters: -1, threshold },
    minDurationOn: 0.2, minDurationOff: 0.5,
  })
  const segs: DiarSeg[] = diar.process(samples).map((r) => ({ start: r.start, end: r.end, speaker: r.speaker }))
  const extractor = new s.SpeakerEmbeddingExtractor({ model: models.embedding, numThreads: threads })
  const bySpeaker = new Map<number, DiarSeg[]>()
  for (const seg of segs) bySpeaker.set(seg.speaker, [...(bySpeaker.get(seg.speaker) ?? []), seg])
  const clusters: Cluster[] = []
  for (const [speaker, own] of bySpeaker) {
    const seconds = own.reduce((n, x) => n + x.end - x.start, 0)
    // the longest stretches first: the cleanest speech for the voiceprint
    const usable = [...own].sort((a, b) => b.end - b.start - (a.end - a.start)).filter((x, i) => i === 0 || x.end - x.start >= PRINT_MIN_S)
    const stream = extractor.createStream()
    let took = 0, energy = 0, count = 0
    for (const x of usable) {
      if (took >= PRINT_S) break
      const piece = samples.subarray(Math.floor(x.start * RATE), Math.min(samples.length, Math.ceil(x.end * RATE)))
      stream.acceptWaveform({ samples: piece, sampleRate: RATE })
      for (let i = 0; i < piece.length; i++) energy += piece[i] * piece[i]
      count += piece.length; took += x.end - x.start
    }
    stream.inputFinished()
    // false: a copied buffer. Electron's memory cage refuses native ones ("External buffers are not allowed")
    clusters.push({ speaker, seconds, embedding: Array.from(extractor.compute(stream, false)), loudness: count ? Math.sqrt(energy / count) : 0 })
  }
  return { segs, clusters }
}
