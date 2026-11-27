// Margin, hybrid meetings: who in the room said each mic line. Pure logic over what the speaker model found
// (voices.ts runs it): voices matched to your voiceprint and to people named before, people on Teams matched by when
// Teams showed them speaking (for when they come through the room's speakers), everyone else "Person N".
// There is no limit on how many voices: the model decides from the audio.

/** a stretch of one voice, in seconds, as sherpa-onnx's diarization gives it */
export type DiarSeg = { start: number; end: number; speaker: number }
/** one voice heard on the mic, with its voiceprint */
export type Cluster = { speaker: number; seconds: number; embedding: number[]; /** its speech's mean loudness (RMS) on the mic */ loudness?: number }
export type KnownVoice = { id: string; name: string; me: boolean; embedding: number[] }
/** a reading of the call app: who it showed as speaking, ms into the meeting */
export type CallSample = { ms: number; speaking: string[] }
export type Label = { label: string; me: boolean; voiceId?: string; via: 'solo' | 'voiceprint' | 'loudest' | 'teams' | 'room' }

/** a voice this close to someone known is them (WeSpeaker ResNet34: the same voice mostly 0.86+, different ones up to 0.85) */
export const SAME_VOICE = 0.82
/**
 * Two voices in one meeting this close are one person the model split in two (seen 0.86-0.97; two different people up
 * to 0.85). It errs on keeping voices apart: one person shown twice is fixed by giving both the same name, but two
 * people joined as one can't be pulled apart on the note.
 */
export const MERGE_VOICE = 0.88
/** a "voice" with less speech than this is a fragment of another one */
export const MIN_VOICE_S = 3
/** a Teams name goes to a voice that speaks while Teams shows them at least this share of its time */
export const TEAMS_SHARE = 0.6

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let d = 0, na = 0, nb = 0
  for (let i = 0; i < Math.min(a.length, b.length); i++) { d += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2 }
  return na && nb ? d / Math.sqrt(na * nb) : 0
}

/** voices in one meeting that sound the same are one: joined, the voiceprint and loudness averaged by time spoken */
export function mergeAlike(segs: DiarSeg[], clusters: Cluster[]): { segs: DiarSeg[]; clusters: Cluster[] } {
  const into = new Map<number, number>()
  const kept: Cluster[] = []
  for (const c of [...clusters].sort((a, b) => b.seconds - a.seconds)) {
    const same = kept.find((k) => cosine(k.embedding, c.embedding) >= MERGE_VOICE)
    if (!same) { kept.push({ ...c }); continue }
    into.set(c.speaker, same.speaker)
    const w = same.seconds + c.seconds
    same.embedding = same.embedding.map((v, i) => (v * same.seconds + c.embedding[i] * c.seconds) / w)
    if (same.loudness !== undefined || c.loudness !== undefined) same.loudness = ((same.loudness ?? 0) * same.seconds + (c.loudness ?? 0) * c.seconds) / w
    same.seconds = w
  }
  if (!into.size) return { segs, clusters }
  return { segs: segs.map((s) => (into.has(s.speaker) ? { ...s, speaker: into.get(s.speaker)! } : s)), clusters: kept.sort((a, b) => a.speaker - b.speaker) }
}

/**
 * fragments (under MIN_VOICE_S, or any voice `keep` turns down) join the voice they sound most like; with no real voice
 * left, they are kept
 */
export function mergeFragments(segs: DiarSeg[], clusters: Cluster[], keep: (c: Cluster) => boolean = (c) => c.seconds >= MIN_VOICE_S): { segs: DiarSeg[]; clusters: Cluster[] } {
  const big = clusters.filter(keep)
  if (!big.length || big.length === clusters.length) return { segs, clusters }
  const into = new Map<number, number>()
  for (const c of clusters) {
    if (big.includes(c)) continue
    let best = big[0], score = -1
    for (const b of big) { const s = cosine(c.embedding, b.embedding); if (s > score) { score = s; best = b } }
    into.set(c.speaker, best.speaker)
  }
  const merged = big.map((b) => ({ ...b, seconds: b.seconds + clusters.filter((c) => into.get(c.speaker) === b.speaker).reduce((n, c) => n + c.seconds, 0) }))
  return { segs: segs.map((s) => (into.has(s.speaker) ? { ...s, speaker: into.get(s.speaker)! } : s)), clusters: merged }
}

/**
 * Teams names for voices: a voice whose speech mostly falls while Teams shows one person speaking is that person.
 * A name that lines up with two or more voices is the room's own Teams device (everyone in the room speaks "as" it),
 * so it names nobody. Your own names never count.
 */
export function teamsNames(segs: DiarSeg[], timeline: CallSample[], exclude: string[] = []): Map<number, string> {
  const skip = new Set(exclude.map((n) => n.toLocaleLowerCase()))
  const byVoice = new Map<number, Map<string, number>>()
  const heard = new Map<number, number>()
  for (const s of segs) {
    const from = s.start * 1000, to = s.end * 1000
    const inside = timeline.filter((r) => r.ms >= from && r.ms <= to)
    heard.set(s.speaker, (heard.get(s.speaker) ?? 0) + inside.length)
    const counts = byVoice.get(s.speaker) ?? new Map<string, number>()
    for (const r of inside) for (const n of r.speaking) if (!skip.has(n.toLocaleLowerCase())) counts.set(n, (counts.get(n) ?? 0) + 1)
    byVoice.set(s.speaker, counts)
  }
  const pick = new Map<number, string>()
  for (const [voice, counts] of byVoice) {
    const total = heard.get(voice) ?? 0
    if (total < 3) continue
    const [name, n] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? []
    if (name && n / total >= TEAMS_SHARE) pick.set(voice, name)
  }
  const claims = new Map<string, number>()
  for (const name of pick.values()) claims.set(name, (claims.get(name) ?? 0) + 1)
  for (const [voice, name] of pick) if ((claims.get(name) ?? 0) > 1) pick.delete(voice)
  return pick
}

/**
 * A label for every voice. One voice alone on the mic is you. Otherwise: the voice nearest your voiceprint is you (with
 * none learned yet, the loudest voice), then people named before (by voiceprint), then people on Teams (by when they
 * spoke), then Person 1, Person 2… in the order
 * they first spoke. Each known person names one voice at most.
 */
export function labelVoices(segs: DiarSeg[], clusters: Cluster[], known: KnownVoice[], teams = new Map<number, string>()): Map<number, Label> {
  const out = new Map<number, Label>()
  if (clusters.length <= 1) { for (const c of clusters) out.set(c.speaker, { label: 'me', me: true, via: 'solo' }); return out }
  // best matches first, so one known voice can't take two people
  const pairs: Array<{ c: Cluster; k: KnownVoice; score: number }> = []
  for (const c of clusters) for (const k of known) { const score = cosine(c.embedding, k.embedding); if (score >= SAME_VOICE) pairs.push({ c, k, score }) }
  pairs.sort((a, b) => b.score - a.score)
  const usedVoice = new Set<string>()
  for (const { c, k } of pairs) {
    if (out.has(c.speaker) || usedVoice.has(k.id)) continue
    usedVoice.add(k.id)
    out.set(c.speaker, k.me ? { label: 'me', me: true, voiceId: k.id, via: 'voiceprint' } : { label: k.name, me: false, voiceId: k.id, via: 'voiceprint' })
  }
  // your voice not learned yet: you sit at the laptop, so the loudest voice on its mic is you (until you say otherwise)
  if (![...out.values()].some((l) => l.me) && !known.some((k) => k.me)) {
    const loudest = clusters.filter((c) => !out.has(c.speaker) && !teams.has(c.speaker) && c.loudness).sort((a, b) => b.loudness! - a.loudness!)[0]
    if (loudest) out.set(loudest.speaker, { label: 'me', me: true, via: 'loudest' })
  }
  const taken = new Set([...out.values()].map((l) => l.label.toLocaleLowerCase()))
  for (const [voice, name] of teams) {
    if (out.has(voice) || taken.has(name.toLocaleLowerCase())) continue
    out.set(voice, { label: name, me: false, via: 'teams' }); taken.add(name.toLocaleLowerCase())
  }
  const firstHeard = new Map<number, number>()
  for (const s of [...segs].sort((a, b) => a.start - b.start)) if (!firstHeard.has(s.speaker)) firstHeard.set(s.speaker, s.start)
  let n = 0
  for (const c of [...clusters].sort((a, b) => (firstHeard.get(a.speaker) ?? 0) - (firstHeard.get(b.speaker) ?? 0))) {
    if (out.has(c.speaker)) continue
    do n++; while (taken.has(`person ${n}`))
    out.set(c.speaker, { label: `Person ${n}`, me: false, via: 'room' })
  }
  return out
}

/**
 * A voice that no line ends up with is a piece of another one (the model splits a voice it isn't sure of): it joins
 * the voice it sounds most like, so the note never shows a voice that said nothing.
 */
export function foldLineless(lines: Array<{ startMs: number; endMs: number }>, segs: DiarSeg[], clusters: Cluster[]): { segs: DiarSeg[]; clusters: Cluster[] } {
  const used = new Set<number>()
  for (const l of lines) {
    let best = -1, most = 0
    for (const x of segs) { const o = Math.min(l.endMs, x.end * 1000) - Math.max(l.startMs, x.start * 1000); if (o > most) { most = o; best = x.speaker } }
    if (best >= 0) used.add(best)
  }
  return mergeFragments(segs, clusters, (c) => used.has(c.speaker))
}

/** each mic line's speaker: the voice that covers most of it ('me' for you); a line no voice covers stays yours */
export function labelLines(lines: Array<{ id: number; startMs: number; endMs: number }>, segs: DiarSeg[], labels: Map<number, Label>): Array<{ id: number; speaker: string }> {
  return lines.map((l) => {
    const cover = new Map<number, number>()
    for (const s of segs) {
      const o = Math.min(l.endMs, s.end * 1000) - Math.max(l.startMs, s.start * 1000)
      if (o > 0) cover.set(s.speaker, (cover.get(s.speaker) ?? 0) + o)
    }
    let voice: number | undefined
    if (cover.size) voice = [...cover].sort((a, b) => b[1] - a[1])[0][0]
    else {
      // between two stretches (the transcriber's times run a little wide): the nearest within a second
      const mid = (l.startMs + l.endMs) / 2
      const near = segs.map((s) => ({ s, d: Math.min(Math.abs(s.start * 1000 - mid), Math.abs(s.end * 1000 - mid)) })).sort((a, b) => a.d - b.d)[0]
      if (near && near.d <= 1000) voice = near.s.speaker
    }
    const label = voice === undefined ? undefined : labels.get(voice)
    return { id: l.id, speaker: !label || label.me ? 'me' : label.label }
  })
}

/** after a call where the mic heard one voice (yours, with the others on the call's audio): learn or refresh your voice */
export function learnsMyVoice(clusters: Cluster[], callAudio: boolean): Cluster | null {
  if (!callAudio || clusters.length !== 1) return null
  return clusters[0].seconds >= 20 ? clusters[0] : null
}

/** a running average of a voiceprint, so it settles over several meetings */
export function blend(old: ArrayLike<number> | null, next: ArrayLike<number>, weight = 0.3): number[] {
  if (!old || old.length !== next.length) return Array.from(next)
  return Array.from(next, (v, i) => old[i] * (1 - weight) + v * weight)
}
