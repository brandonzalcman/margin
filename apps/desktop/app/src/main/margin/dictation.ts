// Margin: dictation in any app. Hold the key (Right Option unless changed), speak, let go: what you said is typed where
// the cursor is, in Outlook or anywhere else. The words come from Apple's on-device speech (the audio helper's
// "dictate"), so nothing leaves the Mac; your names and jargon fix their spelling, and filler words are taken out.
// The Mac helper watches the key and types the words in as keystrokes (key-watch, type-text; the clipboard is left
// alone), with Margin's Accessibility permission.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'

export type DictationKey = 'right-option' | 'right-command' | 'right-control' | 'fn'
export const DICTATION_KEYS: DictationKey[] = ['right-option', 'right-command', 'right-control', 'fn']
export type DictationSettings = { on: boolean; key: DictationKey; tidy: boolean }
export const dictationDefaults: DictationSettings = { on: true, key: 'right-option', tidy: true }
export const dictationOf = (v: { marginDictation?: Partial<DictationSettings> } | undefined): DictationSettings => {
  const d = v?.marginDictation ?? {}
  return { on: d.on !== false, key: DICTATION_KEYS.includes(d.key as DictationKey) ? (d.key as DictationKey) : 'right-option', tidy: d.tidy !== false }
}

/** the pill on screen while you dictate */
export type Pill = { listen(): void; level(v: number): void; words(text: string): void; done(): void; note(text: string): void }

// "um" and friends anywhere; "like" and "you know" only where they stand alone between commas ("it was, like, fine")
const FILLERS = /(^|[\s,.;:!?])(?:u+m+|u+h+|e+r+m+|e+r+|h+m+|m{2,})(?=$|[\s,.;:!?])[,.]?/giu
// a filler or an aside between two commas goes with both: "we should, uh, move" is "we should move"
const ASIDES = /,\s*(?:u+m+|u+h+|e+r+m+|e+r+|h+m+|like|you know|I mean)\s*,/giu
/**
 * What you said, tidied: filler words out, a stutter ("the the") once, spaces and commas put right, a capital to start.
 * Words you meant are never changed (that's respell's job, with your names and jargon).
 */
export function tidy(raw: string): string {
  let t = ` ${raw} `.replace(ASIDES, ' ').replace(FILLERS, '$1')
  t = t.replace(/\b(\p{L}+)(?:\s+\1\b)+/giu, '$1')
  t = t.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/([,;:])\s*([,.;:!?])/g, '$2').replace(/^[\s,.;:]+/, '').trim()
  return t ? t[0].toLocaleUpperCase() + t.slice(1) : ''
}

/** the words heard so far: Apple's final results in order, then the guess at what is being said now */
export function heard(): { add(f: { final: boolean; text: string; startMs: number }): void; text(): string } {
  const finals = new Map<number, string>()
  let volatile = ''
  return {
    add(f) { if (f.final) { finals.set(f.startMs, f.text); volatile = '' } else volatile = f.text },
    text: () => [...[...finals].sort((a, b) => a[0] - b[0]).map(([, t]) => t), volatile].filter(Boolean).join(' ').trim(),
  }
}

export function createDictation(p: {
  macHelper: string
  audioHelper: string
  settings: () => DictationSettings
  /** Apple's speech locale on this Mac (null: not on it yet, or before macOS 26) */
  locale: () => string | null
  /** the microphone chosen in Settings (its UID), null for the Mac's own */
  mic: () => string | null
  /** your names and jargon spelled your way */
  respell: (t: string) => string
  pill: Pill
  run?: typeof spawn
  log?: (s: string) => void
}) {
  const run = p.run ?? spawn
  const log = p.log ?? ((s: string) => console.info(s))
  let watcher: ChildProcessWithoutNullStreams | undefined, watching: DictationKey | undefined
  type Session = { proc: ChildProcessWithoutNullStreams; words: ReturnType<typeof heard>; done: Promise<void>; off?: string; cancelled?: boolean }
  let session: Session | undefined
  let stopped = false, restarts = 0

  const lines = (proc: ChildProcessWithoutNullStreams, on: (m: Record<string, unknown>) => void) => {
    createInterface({ input: proc.stdout }).on('line', (l) => { try { on(JSON.parse(l)) } catch { /* not a line of ours */ } })
    proc.stderr.on('data', () => {})
  }

  function begin() {
    if (session) return
    const locale = p.locale()
    if (!locale) { p.pill.note("Dictation needs Apple's speech on this Mac (macOS 26). Margin is fetching it."); return }
    const proc = run(p.audioHelper, ['dictate', locale, ...(p.mic() ? ['--mic', p.mic()!] : [])], { stdio: 'pipe' }) as ChildProcessWithoutNullStreams
    const words = heard()
    const s: Session = { proc, words, done: new Promise<void>((r) => proc.on('exit', () => r())) }
    session = s
    p.pill.listen()
    lines(proc, (m) => {
      if (m.t === 'speech' && typeof m.text === 'string') { words.add({ final: !!m.final, text: m.text, startMs: Number(m.startMs) || 0 }); p.pill.words(words.text()) }
      else if (m.t === 'level') p.pill.level(Number(m.v) || 0)
      else if (m.t === 'dictate-off') { s.off = String(m.why) }
    })
    proc.on('error', (e) => { s.off = e.message })
  }

  async function finish() {
    const s = session
    if (!s) return
    s.proc.stdin.end('stop\n')
    const timer = setTimeout(() => s.proc.kill(), 4000)
    await s.done
    clearTimeout(timer)
    session = undefined
    if (s.cancelled) return
    if (s.off) { p.pill.note(s.off === 'mic' ? "Margin couldn't use the microphone." : s.off === 'locale' ? "Apple's speech for your language isn't on this Mac yet." : "Dictation couldn't start."); log(`dictation: off (${s.off})`); return }
    const raw = s.words.text()
    const text = p.respell(p.settings().tidy ? tidy(raw) : raw.trim())
    p.pill.done()
    if (!text) return
    const typed = await type(text)
    // counts only: what was said is the person's
    log(`dictation: ${text.split(/\s+/).length} words, ${typed}`)
    if (typed === 'copied') p.pill.note('Margin needs Accessibility to type. It’s on the clipboard: press ⌘V.')
  }

  function type(text: string): Promise<'typed' | 'copied' | 'failed'> {
    return new Promise((resolve) => {
      const proc = run(p.macHelper, ['type-text'], { stdio: 'pipe' }) as ChildProcessWithoutNullStreams
      let out = ''
      proc.stdout.on('data', (d) => { out += d })
      proc.stderr.on('data', () => {})
      proc.on('error', () => resolve('failed'))
      proc.on('exit', () => { try { const r = JSON.parse(out); log(`dictation: into ${r.app ?? 'no app'}, ${r.focus ?? ''}`); resolve(r.typed ? 'typed' : r.copied ? 'copied' : 'failed') } catch { resolve('failed') } })
      proc.stdin.end(text)
    })
  }

  function cancel() {
    if (!session) return
    session.cancelled = true
    session.proc.kill()
    session = undefined
    p.pill.done()
  }

  function watch() {
    const cfg = p.settings()
    if (stopped || !cfg.on) { watcher?.kill(); watcher = undefined; watching = undefined; return }
    if (watcher && watching === cfg.key) return
    watcher?.kill()
    const proc = run(p.macHelper, ['key-watch', cfg.key], { stdio: 'pipe' }) as ChildProcessWithoutNullStreams
    watcher = proc; watching = cfg.key
    lines(proc, (m) => {
      if (m.t === 'ready') { restarts = 0; log(m.trusted === false ? 'dictation: no Accessibility permission, the key is not seen' : `dictation: listening for ${cfg.key}`) }
      else if (m.t === 'down') { log('dictation: key held'); begin() }
      else if (m.t === 'up') void finish()
      else if (m.t === 'cancel') cancel()
    })
    proc.on('exit', () => {
      if (watcher !== proc) return
      watcher = undefined; watching = undefined
      // it stopped on its own: started again, a few times
      if (!stopped && restarts++ < 5) setTimeout(watch, 2000 * restarts).unref?.()
    })
  }

  return {
    /** starts (or stops, or changes key) to match Settings */
    apply: watch,
    stop() { stopped = true; cancel(); watcher?.kill(); watcher = undefined },
    /** for tests and the Settings "Try it" button */
    begin, finish, cancel,
  }
}
export type Dictation = ReturnType<typeof createDictation>
