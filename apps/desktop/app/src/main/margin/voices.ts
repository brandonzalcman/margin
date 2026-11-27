// Margin, hybrid meetings: who in the room said each line of the mic. After a meeting, before its notes are written
// (and before the recording is let go), the mic audio goes through the speaker model (voicesCore.ts, in a worker). Each
// voice is matched to your voiceprint, to people named in earlier meetings and to Teams' "speaking" readings, and every
// other voice is Person 1, Person 2… with no limit on how many. Naming a voice on the note ("Person 2" is Sam) or saying
// "This is me" renames its lines and is remembered for the next meeting. Your voice is also learned on its own from
// calls where the mic heard only you. Voiceprints stay on this Mac.
import { existsSync, mkdirSync, rmSync, createWriteStream } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Store } from '../store'
import type { VoiceModels, FoundVoices } from './voicesCore'
import { blend, foldLineless, labelLines, labelVoices, learnsMyVoice, mergeAlike, mergeFragments, teamsNames, type CallSample, type Cluster, type KnownVoice, type Label } from './voiceLabels'

export type RoomVoice = { speaker: number; label: string; me: boolean; via: Label['via']; seconds: number }

export function createVoices(p: {
  store: Pick<Store, 'db' | 'meeting' | 'segments' | 'setSegmentSpeakers'>
  /** the meeting's mic audio, 16 kHz mono; null when there is no recording */
  micAudio: (id: string) => AsyncIterable<Float32Array> | null
  /** where the two models are, downloaded when missing; null when they can't be had */
  models: () => Promise<VoiceModels | null>
  /** the worker that runs the model */
  find: (audioFile: string, models: VoiceModels) => Promise<FoundVoices>
  /** Teams' "speaking" readings for the meeting, in meeting time */
  timeline: (id: string) => CallSample[]
  myNames: () => string[]
  /** where the raw audio for the worker is put while it runs */
  scratch: string
  /** off in Settings */
  enabled?: () => boolean
  /** the mic lines got new names */
  changed: (id: string) => void
  now?: () => number
  log?: (s: string) => void
}) {
  const db = p.store.db
  const now = p.now ?? Date.now
  const log = p.log ?? ((s: string) => console.info(s))
  db.exec(`CREATE TABLE IF NOT EXISTS margin_voices (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, me INTEGER NOT NULL DEFAULT 0, embedding TEXT NOT NULL, meetings INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS margin_meeting_voices (
      meeting_id TEXT NOT NULL, speaker INTEGER NOT NULL, label TEXT NOT NULL, me INTEGER NOT NULL, via TEXT NOT NULL,
      seconds REAL NOT NULL, embedding TEXT NOT NULL, voice_id TEXT, PRIMARY KEY (meeting_id, speaker));`)
  const running = new Map<string, Promise<void>>()

  const known = (): KnownVoice[] => db.prepare('SELECT id, name, me, embedding FROM margin_voices').all()
    .map((r) => ({ id: String(r.id), name: String(r.name), me: !!r.me, embedding: JSON.parse(String(r.embedding)) as number[] }))
  const roomOf = (id: string) => db.prepare('SELECT * FROM margin_meeting_voices WHERE meeting_id = ? ORDER BY me DESC, label').all(id)
    .map((r) => ({ speaker: Number(r.speaker), label: String(r.label), me: !!r.me, via: String(r.via) as Label['via'], seconds: Number(r.seconds), embedding: JSON.parse(String(r.embedding)) as number[], voiceId: r.voice_id == null ? null : String(r.voice_id) }))

  /** saves a voiceprint: blended into the same person's, or a new person */
  const remember = (name: string, me: boolean, embedding: number[], weight = 0.3): string => {
    const row = (me ? db.prepare('SELECT id, embedding FROM margin_voices WHERE me = 1').get() : db.prepare('SELECT id, embedding FROM margin_voices WHERE me = 0 AND lower(name) = lower(?)').get(name)) as { id: string; embedding: string } | undefined
    if (row) {
      db.prepare('UPDATE margin_voices SET name = ?, embedding = ?, meetings = meetings + 1, updated_at = ? WHERE id = ?').run(name, JSON.stringify(blend(JSON.parse(row.embedding), embedding, weight)), now(), row.id)
      return row.id
    }
    const id = randomUUID()
    db.prepare('INSERT INTO margin_voices (id, name, me, embedding, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, name, me ? 1 : 0, JSON.stringify(embedding), now())
    return id
  }

  const micLines = (id: string) => p.store.segments(id, { hidden: true }).filter((s) => s.track === 'me')

  async function run(id: string) {
    if (p.enabled && !p.enabled()) return
    const lines = micLines(id)
    if (lines.length < 2) return
    const audio = p.micAudio(id)
    if (!audio) return
    const models = await p.models()
    if (!models) { log('room voices: no speaker model, the mic stays You'); return }
    mkdirSync(p.scratch, { recursive: true })
    const file = join(p.scratch, `${id}.f32`)
    const t0 = now()
    let found: FoundVoices
    try {
      const out = createWriteStream(file)
      for await (const chunk of audio) if (!out.write(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength))) await once(out, 'drain')
      out.end(); await once(out, 'finish')
      found = await p.find(file, models)
    } finally { rmSync(file, { force: true }) }
    const alike = mergeAlike(found.segs, found.clusters)
    const { segs, clusters } = mergeFragments(alike.segs, alike.clusters)
    // the other side came through the call's own audio (Teams on this Mac): the mic is the room
    const callAudio = p.store.segments(id).some((s) => s.track === 'them')
    const mine = learnsMyVoice(clusters, callAudio)
    if (mine) { remember('Me', true, mine.embedding); log(`room voices: learned your voice from ${Math.round(mine.seconds)} s of a call`) }
    const spans = lines.map((l) => ({ id: l.id, startMs: l.startMs, endMs: l.endMs }))
    const final = foldLineless(spans, segs, clusters)
    const labels = labelVoices(final.segs, final.clusters, known(), teamsNames(final.segs, p.timeline(id), p.myNames()))
    save(id, final.clusters, labels)
    const named = labelLines(spans, final.segs, labels)
    const moved = named.filter((n, i) => n.speaker !== (lines[i].speaker ?? 'me'))
    if (moved.length) p.store.setSegmentSpeakers(moved)
    // counts only: names belong to the people in the room
    log(`room voices: ${final.clusters.length} voices in ${Math.round((now() - t0) / 1000)} s, ${[...labels.values()].filter((l) => l.via === 'voiceprint').length} known, ${[...labels.values()].filter((l) => l.via === 'teams').length} by Teams, ${moved.length} of ${lines.length} mic lines moved`)
    if (moved.length) p.changed(id)
  }

  function save(id: string, clusters: Cluster[], labels: Map<number, Label>) {
    db.exec('BEGIN')
    try {
      db.prepare('DELETE FROM margin_meeting_voices WHERE meeting_id = ?').run(id)
      const put = db.prepare('INSERT INTO margin_meeting_voices (meeting_id, speaker, label, me, via, seconds, embedding, voice_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      if (clusters.length > 1) for (const c of clusters) {
        const l = labels.get(c.speaker)!
        put.run(id, c.speaker, l.label, l.me ? 1 : 0, l.via, c.seconds, JSON.stringify(c.embedding), l.voiceId ?? null)
      }
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
  }

  /** the mic lines now said by `from` go to `to` ('me' for you) */
  const relabel = (id: string, from: { label: string; me: boolean }, to: string) => {
    const ids = micLines(id).filter((s) => (from.me ? !s.speaker || s.speaker === 'me' : s.speaker === from.label)).map((s) => s.id)
    if (ids.length) p.store.setSegmentSpeakers(ids.map((x) => ({ id: x, speaker: to })))
  }

  return {
    /** finds the room's voices for a meeting just recorded (one at a time per meeting); never throws */
    process(id: string): Promise<void> {
      const cur = running.get(id)
      if (cur) return cur
      const job = run(id).catch((e) => console.error('room voices failed; the mic stays You', e)).finally(() => running.delete(id))
      running.set(id, job)
      return job
    },
    /** resolves once a meeting's run (if any) is over */
    settled: (id: string): Promise<void> => running.get(id) ?? Promise.resolve(),
    /** the voices heard on a meeting's mic, you first; empty when it heard one. Voices given the same name are one. */
    list(id: string): RoomVoice[] {
      const out: RoomVoice[] = []
      for (const { speaker, label, me, via, seconds } of roomOf(id)) {
        const same = out.find((o) => o.me === me && o.label.toLocaleLowerCase() === label.toLocaleLowerCase())
        if (same) same.seconds += seconds; else out.push({ speaker, label, me, via, seconds })
      }
      return out
    },
    /** names a voice; its lines take the name, and the voice is known next time */
    rename(id: string, speaker: number, rawName: string): RoomVoice[] | null {
      const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 80)
      const all = roomOf(id)
      const v = all.find((x) => x.speaker === speaker)
      if (!v || !name || name.toLocaleLowerCase() === 'me') return null
      // naming the voice taken for you (the loudest) says it was someone else: you are left for "This is me"
      relabel(id, v, name)
      for (const x of all.filter((x) => x.me === v.me && x.label === v.label)) {
        const voiceId = remember(name, false, x.embedding, 0.5)
        db.prepare("UPDATE margin_meeting_voices SET label = ?, me = 0, via = 'voiceprint', voice_id = ? WHERE meeting_id = ? AND speaker = ?").run(name, voiceId, id, x.speaker)
      }
      p.changed(id)
      return this.list(id)
    },
    /** "This is me": the voice is you, and the voice that was you takes its old label */
    markMe(id: string, speaker: number): RoomVoice[] | null {
      const all = roomOf(id)
      const v = all.find((x) => x.speaker === speaker)
      if (!v || v.me) return v ? this.list(id) : null
      const wasMe = all.find((x) => x.me)
      // lines first by id, so the two sets don't run together
      const toMe = micLines(id).filter((s) => s.speaker === v.label).map((s) => s.id)
      if (wasMe) relabel(id, wasMe, v.label)
      if (toMe.length) p.store.setSegmentSpeakers(toMe.map((x) => ({ id: x, speaker: 'me' })))
      const voiceId = remember('Me', true, v.embedding, 0.5)
      for (const x of all.filter((x) => x.me)) db.prepare("UPDATE margin_meeting_voices SET label = ?, me = 0, via = 'room', voice_id = NULL WHERE meeting_id = ? AND speaker = ?").run(v.label, id, x.speaker)
      for (const x of all.filter((x) => !x.me && x.label === v.label)) db.prepare("UPDATE margin_meeting_voices SET label = 'me', me = 1, via = 'voiceprint', voice_id = ? WHERE meeting_id = ? AND speaker = ?").run(voiceId, id, x.speaker)
      p.changed(id)
      return this.list(id)
    },
    /** forgets every voiceprint (Settings) */
    forgetAll() { db.exec('DELETE FROM margin_voices') },
    knownCount: () => Number((db.prepare('SELECT count(*) AS n FROM margin_voices').get() as { n: number }).n),
    /** a meeting deleted: its voices go with it */
    forget(id: string) { db.prepare('DELETE FROM margin_meeting_voices WHERE meeting_id = ?').run(id) },
  }
}
export type Voices = ReturnType<typeof createVoices>

/** the two models, from sherpa-onnx's releases (Apache-2.0 / CC-BY-4.0), checked by hash */
export const VOICE_MODELS = {
  segmentation: { url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2', sha256: '24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488', bytes: 6958444, fileName: 'segmentation.tar.bz2', inside: 'sherpa-onnx-pyannote-segmentation-3-0/model.onnx' },
  embedding: { url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_resnet34.onnx', sha256: '5ef208a9da1453335308a6b6f4e6dfbd7e183a38b604de0a57664f45d257fe94', bytes: 26534365, fileName: 'wespeaker_en_voxceleb_resnet34.onnx' },
} as const

export const modelsReady = (dir: string) => existsSync(join(dir, VOICE_MODELS.segmentation.inside)) && existsSync(join(dir, VOICE_MODELS.embedding.fileName))
