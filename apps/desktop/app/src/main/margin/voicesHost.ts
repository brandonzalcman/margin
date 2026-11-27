// Margin: runs the voices worker (voicesWorker.ts) and fetches its two models into the models folder.
import { utilityProcess, type UtilityProcess } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { availableParallelism } from 'node:os'
import { ensureFile } from '../downloader'
import { BRAND } from '../../shared/brand'
import type { FoundVoices, VoiceModels } from './voicesCore'
import { modelsReady, VOICE_MODELS } from './voices'

/** the worker is let go this long after its last job: the model holds a few hundred MB */
const IDLE_MS = 60_000
/** an hour of audio takes a few minutes; past this the meeting's notes go ahead without room voices */
const JOB_MS = 20 * 60_000

export function voicesWorker(workerPath: string) {
  let proc: UtilityProcess | undefined, idle: NodeJS.Timeout | undefined, next = 1
  const pending = new Map<number, { resolve: (v: FoundVoices) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>()
  const fail = (e: Error) => { for (const w of pending.values()) { clearTimeout(w.timer); w.reject(e) } pending.clear() }
  const ensure = () => {
    if (proc) return proc
    const p = utilityProcess.fork(workerPath, [], { serviceName: `${BRAND} Voices` })
    p.on('message', (m: { id: number; ok: boolean; result?: FoundVoices; error?: string }) => {
      const w = pending.get(m.id); if (!w) return
      pending.delete(m.id); clearTimeout(w.timer)
      if (m.ok && m.result) w.resolve(m.result); else w.reject(new Error(m.error ?? 'room voices failed'))
      if (!pending.size) { clearTimeout(idle); idle = setTimeout(() => { proc?.kill(); proc = undefined }, IDLE_MS) }
    })
    p.on('exit', (code) => { if (proc === p) proc = undefined; fail(new Error(`the voices worker stopped (code ${code})`)) })
    return (proc = p)
  }
  return {
    find(audio: string, models: VoiceModels): Promise<FoundVoices> {
      clearTimeout(idle)
      const id = next++
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); proc?.kill(); proc = undefined; reject(new Error('room voices took too long')) }, JOB_MS)
        pending.set(id, { resolve, reject, timer })
        // half the cores (2 to 4): about a fifteenth of the meeting's length, and the Mac stays usable
        ensure().postMessage({ id, audio, models, threads: Math.min(4, Math.max(2, Math.floor(availableParallelism() / 2))) })
      })
    },
    stop() { clearTimeout(idle); proc?.kill(); proc = undefined },
  }
}

const run = promisify(execFile)
let fetching: Promise<VoiceModels | null> | undefined

/** the models in dir, downloaded the first time (about 33 MB); null when that fails (no network): the mic stays You */
export function ensureVoiceModels(dir: string): Promise<VoiceModels | null> {
  const paths = { segmentation: join(dir, VOICE_MODELS.segmentation.inside), embedding: join(dir, VOICE_MODELS.embedding.fileName) }
  if (modelsReady(dir)) return Promise.resolve(paths)
  return (fetching ??= (async () => {
    try {
      const e = VOICE_MODELS.embedding, s = VOICE_MODELS.segmentation
      await ensureFile({ url: e.url, sha256: e.sha256, sizeGB: e.bytes / 1e9, dir, fileName: e.fileName })
      const tar = await ensureFile({ url: s.url, sha256: s.sha256, sizeGB: s.bytes / 1e9, dir, fileName: s.fileName })
      await run('/usr/bin/tar', ['-xjf', tar, '-C', dir])
      return modelsReady(dir) ? paths : null
    } catch (err) { console.warn('room voices: the speaker model could not be fetched', err); return null }
    finally { fetching = undefined }
  })())
}
