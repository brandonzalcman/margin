import { beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../src/main/store'
import { initMeetings } from '../src/main/meeting'
import { createVoices, type Voices } from '../src/main/margin/voices'
import type { FoundVoices } from '../src/main/margin/voicesCore'

const print = (who: number) => Array.from({ length: 16 }, (_, i) => (i === who ? 1 : 0))
// three voices in the room take turns, 10 s each: the loudest (1) is at the laptop
const room: FoundVoices = {
  segs: [0, 1, 2, 0, 1, 2].map((speaker, i) => ({ start: i * 10, end: i * 10 + 10, speaker })),
  clusters: [{ speaker: 0, seconds: 20, embedding: print(0), loudness: 0.02 }, { speaker: 1, seconds: 20, embedding: print(1), loudness: 0.08 }, { speaker: 2, seconds: 20, embedding: print(2), loudness: 0.03 }],
}

let store: Store, voices: Voices, found: FoundVoices, changed: string[], teams: Array<{ ms: number; speaking: string[] }>
const meeting = () => store.createMeeting({ title: 'Board', startedAt: 1, endedAt: 2, eventId: null, app: 'Teams', attendees: [], state: 'done' }).id
const micLines = (id: string) => {
  store.addSegments([0, 1, 2, 3, 4, 5].map((i) => ({ meetingId: id, track: 'me' as const, startMs: i * 10_000 + 500, endMs: i * 10_000 + 9500, text: `line ${i}`, speaker: null, hidden: false, echoConfident: false })))
  store.addSegments([{ meetingId: id, track: 'them' as const, startMs: 61_000, endMs: 64_000, text: 'from Teams', speaker: 'Priya', hidden: false, echoConfident: false }])
}
const speakers = (id: string) => store.segments(id).filter((s) => s.track === 'me').map((s) => s.speaker ?? 'me')

beforeEach(() => {
  store = openStore(':memory:'); initMeetings(store)
  found = room; changed = []; teams = []
  voices = createVoices({
    store, scratch: mkdtempSync(join(tmpdir(), 'mg-voices-')), myNames: () => ['Brandon'], timeline: () => teams,
    micAudio: () => (async function* () { yield new Float32Array(16000) })(),
    models: async () => ({ segmentation: 'seg', embedding: 'emb' }), find: async () => found,
    changed: (id) => changed.push(id), log: () => {},
  })
})

describe('room voices on a meeting', () => {
  it('names each mic line by its voice: you (loudest, before your voice is known), then Person 1, Person 2', async () => {
    const id = meeting(); micLines(id)
    await voices.process(id)
    expect(speakers(id)).toEqual(['Person 1', 'me', 'Person 2', 'Person 1', 'me', 'Person 2'])
    expect(voices.list(id).map((v) => [v.label, v.via])).toEqual([['me', 'loudest'], ['Person 1', 'room'], ['Person 2', 'room']])
    expect(changed).toEqual([id])
    // the Teams side is left alone
    expect(store.segments(id).find((s) => s.track === 'them')!.speaker).toBe('Priya')
  })

  it('naming a voice renames its lines and recognises it in the next meeting', async () => {
    const a = meeting(); micLines(a)
    await voices.process(a)
    voices.rename(a, 2, '  Sam  Lee ')
    expect(speakers(a)).toEqual(['Person 1', 'me', 'Sam Lee', 'Person 1', 'me', 'Sam Lee'])
    const b = meeting(); micLines(b)
    await voices.process(b)
    expect(voices.list(b).find((v) => v.speaker === 2)).toMatchObject({ label: 'Sam Lee', via: 'voiceprint' })
    expect(voices.rename(a, 2, 'me')).toBeNull()
    expect(voices.rename(a, 9, 'Nobody')).toBeNull()
  })

  it('one person shown as two voices becomes one by giving both the same name', async () => {
    const id = meeting(); micLines(id)
    await voices.process(id)
    voices.rename(id, 0, 'Sam')
    const list = voices.rename(id, 2, 'sam')!
    expect(list.map((v) => [v.label, v.seconds])).toEqual([['me', 20], ['Sam', 40]])
    expect(new Set(speakers(id))).toEqual(new Set(['Sam', 'sam', 'me']))
  })

  it('"This is me" swaps you with the voice that was guessed, and is remembered', async () => {
    const a = meeting(); micLines(a)
    await voices.process(a)
    voices.markMe(a, 0)
    expect(speakers(a)).toEqual(['me', 'Person 1', 'Person 2', 'me', 'Person 1', 'Person 2'])
    expect(voices.list(a)[0]).toMatchObject({ speaker: 0, me: true })
    // next time the louder voice is not taken for you
    const b = meeting(); micLines(b)
    await voices.process(b)
    expect(voices.list(b).find((v) => v.me)).toMatchObject({ speaker: 0, via: 'voiceprint' })
  })

  it('a remote person heard through the room speakers is named from Teams', async () => {
    teams = Array.from({ length: 25 }, (_, i) => ({ ms: 20_000 + i * 400, speaking: ['Priya Shah'] }))
    const id = meeting(); micLines(id)
    await voices.process(id)
    expect(voices.list(id).find((v) => v.speaker === 2)).toMatchObject({ label: 'Priya Shah', via: 'teams' })
  })

  it('a call where the mic heard only you teaches your voice, and names nothing', async () => {
    found = { segs: [{ start: 0, end: 60, speaker: 0 }], clusters: [{ speaker: 0, seconds: 60, embedding: print(5), loudness: 0.01 }] }
    const a = meeting(); micLines(a)
    await voices.process(a)
    expect(voices.list(a)).toEqual([])
    expect(speakers(a).every((s) => s === 'me')).toBe(true)
    expect(voices.knownCount()).toBe(1)
    // in the board room, the quiet voice that matches is you, not the loudest one
    found = { ...room, clusters: room.clusters.map((c) => (c.speaker === 2 ? { ...c, embedding: print(5) } : c)) }
    const b = meeting(); micLines(b)
    await voices.process(b)
    expect(voices.list(b).find((v) => v.me)).toMatchObject({ speaker: 2, via: 'voiceprint' })
  })

  it('a failing model leaves the mic as you and never throws', async () => {
    const id = meeting(); micLines(id)
    const broken = createVoices({ store, scratch: mkdtempSync(join(tmpdir(), 'mg-v-')), myNames: () => [], timeline: () => [], micAudio: () => (async function* () { yield new Float32Array(1) })(),
      models: async () => ({ segmentation: 's', embedding: 'e' }), find: async () => { throw new Error('boom') }, changed: () => {}, log: () => {} })
    const err = console.error; console.error = () => {}
    await expect(broken.process(id)).resolves.toBeUndefined()
    console.error = err
    expect(speakers(id).every((s) => s === 'me')).toBe(true)
  })

  it('turned off, or without models, nothing changes', async () => {
    const id = meeting(); micLines(id)
    const off = createVoices({ store, scratch: tmpdir(), myNames: () => [], timeline: () => [], micAudio: () => null, models: async () => null, find: async () => found, changed: () => {}, enabled: () => false, log: () => {} })
    await off.process(id)
    expect(speakers(id).every((s) => s === 'me')).toBe(true)
  })
})
