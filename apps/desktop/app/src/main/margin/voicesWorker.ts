// Margin: the voices worker (an Electron utility process), so finding voices in an hour of audio never holds up the
// window. It is given a file of raw 16 kHz float32 mic audio and the models, and answers with the voices it found.
import { readFileSync } from 'node:fs'
import { findVoices, type VoiceModels } from './voicesCore'

type Ask = { id: number; audio: string; models: VoiceModels; threads?: number }
const port = (process as unknown as { parentPort: { on(e: 'message', fn: (m: { data: Ask }) => void): void; postMessage(m: unknown): void } }).parentPort

port.on('message', ({ data }) => {
  try {
    const buf = readFileSync(data.audio)
    const samples = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4))
    port.postMessage({ id: data.id, ok: true, result: findVoices(samples, data.models, data.threads) })
  } catch (e) {
    port.postMessage({ id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) })
  }
})
