import { describe, expect, it } from 'vitest'
import { blend, cosine, foldLineless, labelLines, labelVoices, learnsMyVoice, mergeAlike, mergeFragments, teamsNames, type Cluster, type DiarSeg, type KnownVoice } from '../src/main/margin/voiceLabels'

// a voiceprint per person: a direction in 16 dimensions, with a little noise for "the same voice, another day"
const print = (who: number, noise = 0) => Array.from({ length: 16 }, (_, i) => (i === who ? 1 : 0) + noise * Math.sin((i + 1) * (who + 3)))
const voice = (speaker: number, seconds: number, who = speaker): Cluster => ({ speaker, seconds, embedding: print(who) })
// a board meeting: each voice speaks in turn for 10 s, round and round
const rounds = (voices: number[], times = 3): DiarSeg[] => {
  const out: DiarSeg[] = []
  let t = 0
  for (let r = 0; r < times; r++) for (const v of voices) { out.push({ start: t, end: t + 10, speaker: v }); t += 10 }
  return out
}

describe('voices in the room', () => {
  it('cosine: the same voice is close, different voices are not', () => {
    expect(cosine(print(1), print(1, 0.1))).toBeGreaterThan(0.9)
    expect(cosine(print(1), print(2))).toBeLessThan(0.1)
    expect(cosine([], [])).toBe(0)
  })

  it('the board room: you and six others in the room are seven voices, no cap', () => {
    const ids = [0, 1, 2, 3, 4, 5, 6]
    const segs = rounds(ids)
    const clusters = ids.map((v) => voice(v, 30))
    const me: KnownVoice = { id: 'v-me', name: 'Me', me: true, embedding: print(3, 0.1) }
    const labels = labelVoices(segs, clusters, [me])
    expect(labels.get(3)).toMatchObject({ label: 'me', me: true, via: 'voiceprint' })
    expect([0, 1, 2, 4, 5, 6].map((v) => labels.get(v)!.label)).toEqual(['Person 1', 'Person 2', 'Person 3', 'Person 4', 'Person 5', 'Person 6'])
  })

  it('more than ten people still each get their own label', () => {
    const ids = Array.from({ length: 14 }, (_, i) => i)
    const labels = labelVoices(rounds(ids, 1), ids.map((v) => voice(v, 10)), [])
    expect(new Set([...labels.values()].map((l) => l.label)).size).toBe(14)
    expect(labels.get(13)!.label).toBe('Person 14')
  })

  it('people named in an earlier meeting are recognised, each name used once', () => {
    const segs = rounds([0, 1, 2])
    const known: KnownVoice[] = [{ id: 'v-sam', name: 'Sam', me: false, embedding: print(1, 0.05) }]
    const labels = labelVoices(segs, [voice(0, 30), voice(1, 30), voice(2, 30, 1)], known)
    // two voices sound like Sam: only the closer one gets the name
    const sams = [...labels.values()].filter((l) => l.label === 'Sam')
    expect(sams).toHaveLength(1)
    expect([...labels.values()].map((l) => l.label).sort()).toEqual(['Person 1', 'Person 2', 'Sam'].sort())
  })

  it('a voice that does not match anyone well enough is not given their name', () => {
    const known: KnownVoice[] = [{ id: 'v-sam', name: 'Sam', me: false, embedding: print(9) }]
    const labels = labelVoices(rounds([0, 1]), [voice(0, 30), voice(1, 30)], known)
    expect([...labels.values()].every((l) => l.via === 'room')).toBe(true)
  })

  it('before your voice is learned, the loudest voice (at the laptop) is you', () => {
    const labels = labelVoices(rounds([0, 1, 2]), [{ ...voice(0, 30), loudness: 0.02 }, { ...voice(1, 30), loudness: 0.09 }, { ...voice(2, 30), loudness: 0.03 }], [])
    expect(labels.get(1)).toMatchObject({ label: 'me', via: 'loudest' })
    expect(labels.get(0)!.label).toBe('Person 1')
    // once it is learned, loudness counts for nothing
    const learned = labelVoices(rounds([0, 1]), [{ ...voice(0, 30), loudness: 0.01 }, { ...voice(1, 30), loudness: 0.09 }], [{ id: 'm', name: 'Me', me: true, embedding: print(0) }])
    expect(learned.get(0)!.me).toBe(true)
    expect(learned.get(1)!.label).toBe('Person 1')
  })

  it('one voice alone on the mic is you', () => {
    expect(labelVoices(rounds([4]), [voice(4, 30)], []).get(4)).toMatchObject({ label: 'me', me: true, via: 'solo' })
  })

  it('one person the model split in two is joined back by voiceprint; alike but different voices are not', () => {
    const split = mergeAlike(rounds([0, 1, 2], 1), [voice(0, 40), { speaker: 1, seconds: 10, embedding: print(0, 0.05), loudness: 0.1 }, voice(2, 30)])
    expect(split.clusters.map((c) => [c.speaker, c.seconds])).toEqual([[0, 50], [2, 30]])
    expect(split.segs.map((s) => s.speaker)).toEqual([0, 0, 2])
    // 0.74 apart is two people (two different voices measured up to that)
    const near = [1, 0.74 / Math.sqrt(1 - 0.74 ** 2)]
    expect(mergeAlike([], [{ speaker: 0, seconds: 9, embedding: [1, 0] }, { speaker: 1, seconds: 9, embedding: near }]).clusters).toHaveLength(2)
  })

  it('a voice no line ends up with joins the voice it sounds like', () => {
    const segs: DiarSeg[] = [{ start: 0, end: 10, speaker: 0 }, { start: 10, end: 20, speaker: 1 }, { start: 19, end: 20.5, speaker: 2 }]
    const out = foldLineless([{ startMs: 0, endMs: 9000 }, { startMs: 10_000, endMs: 20_000 }], segs, [voice(0, 10), voice(1, 10), { speaker: 2, seconds: 5, embedding: print(1, 0.2) }])
    expect(out.clusters.map((c) => c.speaker)).toEqual([0, 1])
    expect(out.segs.map((s) => s.speaker)).toEqual([0, 1, 1])
  })

  it('a stray few seconds joins the voice it sounds like', () => {
    const segs: DiarSeg[] = [...rounds([0, 1]), { start: 100, end: 101.5, speaker: 2 }]
    const out = mergeFragments(segs, [voice(0, 30), voice(1, 30), { speaker: 2, seconds: 1.5, embedding: print(1, 0.1) }])
    expect(out.clusters.map((c) => c.speaker)).toEqual([0, 1])
    expect(out.clusters[1].seconds).toBe(31.5)
    expect(out.segs.at(-1)!.speaker).toBe(1)
  })
})

describe('Teams timing', () => {
  // Teams shows who is speaking; samples every 400 ms
  const showing = (from: number, to: number, names: string[]) => {
    const out = []
    for (let ms = from * 1000; ms < to * 1000; ms += 400) out.push({ ms, speaking: names })
    return out
  }

  it('a voice that speaks while Teams shows one remote person is that person', () => {
    const segs: DiarSeg[] = [{ start: 0, end: 10, speaker: 0 }, { start: 10, end: 20, speaker: 1 }, { start: 20, end: 30, speaker: 0 }]
    const timeline = [...showing(0, 10, ['Priya Shah']), ...showing(20, 30, ['Priya Shah'])]
    const names = teamsNames(segs, timeline)
    expect(names.get(0)).toBe('Priya Shah')
    expect(names.has(1)).toBe(false)
    const labels = labelVoices(segs, [voice(0, 20), voice(1, 10)], [], names)
    expect(labels.get(0)).toMatchObject({ label: 'Priya Shah', via: 'teams' })
    expect(labels.get(1)!.label).toBe('Person 1')
  })

  it("the room's own Teams device names nobody: everyone in the room speaks as it", () => {
    const segs = rounds([0, 1, 2], 1)
    const names = teamsNames(segs, showing(0, 30, ['Board Room']))
    expect(names.size).toBe(0)
  })

  it('your own Teams name is left out', () => {
    const segs: DiarSeg[] = [{ start: 0, end: 10, speaker: 0 }, { start: 10, end: 20, speaker: 1 }]
    expect(teamsNames(segs, showing(0, 10, ['Brandon Z']), ['brandon z']).size).toBe(0)
  })

  it('a voiceprint match wins over a Teams guess for the same person', () => {
    const segs = rounds([0, 1], 1)
    const known: KnownVoice[] = [{ id: 'v-p', name: 'Priya Shah', me: false, embedding: print(1) }]
    const labels = labelVoices(segs, [voice(0, 10), voice(1, 10)], known, new Map([[0, 'Priya Shah']]))
    expect(labels.get(1)!.label).toBe('Priya Shah')
    expect(labels.get(0)!.label).toBe('Person 1')
  })
})

describe('mic lines', () => {
  const labels = labelVoices(rounds([0, 1], 1), [voice(0, 10), voice(1, 10)], [{ id: 'm', name: 'Me', me: true, embedding: print(0) }])

  it('each line goes to the voice that covers most of it; you stay "me"', () => {
    const segs = rounds([0, 1], 1)
    const out = labelLines([{ id: 1, startMs: 1000, endMs: 9000 }, { id: 2, startMs: 9500, endMs: 19000 }], segs, labels)
    expect(out).toEqual([{ id: 1, speaker: 'me' }, { id: 2, speaker: 'Person 1' }])
  })

  it('a line just outside a stretch goes to the nearest voice; far from any, it stays yours', () => {
    const segs: DiarSeg[] = [{ start: 0, end: 5, speaker: 1 }]
    expect(labelLines([{ id: 1, startMs: 5300, endMs: 5900 }], segs, labels)).toEqual([{ id: 1, speaker: 'Person 1' }])
    expect(labelLines([{ id: 2, startMs: 30000, endMs: 31000 }], segs, labels)).toEqual([{ id: 2, speaker: 'me' }])
  })
})

describe('learning your voice', () => {
  it('learns from a call where the mic heard only you for long enough', () => {
    expect(learnsMyVoice([voice(0, 40)], true)?.speaker).toBe(0)
    expect(learnsMyVoice([voice(0, 10)], true)).toBeNull()
    expect(learnsMyVoice([voice(0, 40)], false)).toBeNull()
    expect(learnsMyVoice([voice(0, 40), voice(1, 40)], true)).toBeNull()
  })

  it('blends a new reading into the old one', () => {
    expect(blend(null, [1, 0])).toEqual([1, 0])
    expect(blend([1, 0], [0, 1])).toEqual([0.7, 0.3])
    expect(blend([1, 0, 0], [0, 1])).toEqual([0, 1])
  })
})
