import { describe, expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { createDictation, dictationOf, heard, tidy, type Pill } from '../src/main/margin/dictation'

describe('tidy', () => {
  it('takes out filler words and stutters, keeps what was meant', () => {
    expect(tidy('um so I I think we should, uh, move the meeting to Friday.')).toBe('So I think we should move the meeting to Friday.')
    expect(tidy('Hmm, the the budget is fine, like, mostly.')).toBe('The budget is fine mostly.')
    expect(tidy('it was, you know, fine')).toBe('It was fine')
  })
  it('leaves real words alone', () => {
    expect(tidy('I like the plan. Umbrella insurance is due.')).toBe('I like the plan. Umbrella insurance is due.')
    expect(tidy('Error rates are down')).toBe('Error rates are down')
  })
  it('spacing and nothing said', () => {
    expect(tidy('  hello ,  world  . ')).toBe('Hello, world.')
    expect(tidy('um uh')).toBe('')
  })
})

describe('words heard', () => {
  it('finals in order, then what is being said now; a final replaces the guess', () => {
    const h = heard()
    h.add({ final: false, text: 'Hi Sam', startMs: 0 })
    expect(h.text()).toBe('Hi Sam')
    h.add({ final: true, text: 'Hi Sam,', startMs: 0 })
    h.add({ final: false, text: 'see you', startMs: 1200 })
    expect(h.text()).toBe('Hi Sam, see you')
    h.add({ final: true, text: 'see you Friday.', startMs: 1200 })
    expect(h.text()).toBe('Hi Sam, see you Friday.')
  })
})

describe('settings', () => {
  it('on, Right Option and tidy unless set otherwise', () => {
    expect(dictationOf({})).toEqual({ on: true, key: 'right-option', tidy: true })
    expect(dictationOf({ marginDictation: { on: false, key: 'fn' } })).toEqual({ on: false, key: 'fn', tidy: true })
    expect(dictationOf({ marginDictation: { key: 'space' as never } }).key).toBe('right-option')
  })
})

// a stand-in for the two helpers
type Fake = EventEmitter & { stdin: PassThrough; stdout: PassThrough; stderr: PassThrough; kill(): void; args: string[]; typed?: string }
function helpers(speech: Array<Record<string, unknown>>, typedResult = { typed: true, copied: false }) {
  const procs: Fake[] = []
  const run = ((_cmd: string, args: string[]) => {
    const p = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), args, kill() { p.emit('exit', null) } }) as Fake
    procs.push(p)
    if (args[0] === 'dictate') {
      setImmediate(() => { p.stdout.write(JSON.stringify({ t: 'dictate-ready' }) + '\n'); for (const s of speech) p.stdout.write(JSON.stringify(s) + '\n') })
      let got = ''
      p.stdin.on('data', (d) => { got += d; if (got.includes('stop')) setTimeout(() => p.emit('exit', 0), 5) })
    }
    if (args[0] === 'type-text') {
      let got = ''
      p.stdin.on('data', (d) => { got += d })
      p.stdin.on('finish', () => { p.typed = got; p.stdout.write(JSON.stringify(typedResult)); setTimeout(() => p.emit('exit', 0), 5) })
    }
    return p
  }) as never
  return { run, procs }
}
const pill = () => { const seen: string[] = []; const p: Pill = { listen: () => seen.push('listen'), level: () => {}, words: (t) => seen.push(`words:${t}`), done: () => seen.push('done'), note: (t) => seen.push(`note:${t}`) }; return { p, seen } }
const tick = () => new Promise((r) => setTimeout(r, 30))

describe('hold, speak, let go', () => {
  it('types what was said, tidied and spelled your way', async () => {
    const { run, procs } = helpers([{ t: 'speech', final: true, startMs: 0, text: 'um hi Sarah,' }, { t: 'speech', final: false, startMs: 900, text: 'thanks for the gantt chart' }])
    const { p, seen } = pill()
    const d = createDictation({ macHelper: 'mac', audioHelper: 'audio', settings: () => ({ on: true, key: 'right-option', tidy: true }), locale: () => 'en-AU', mic: () => null,
      respell: (t) => t.replace('Sarah', 'Sara').replace('gantt', 'Gantt'), pill: p, run, log: () => {} })
    d.begin(); await tick()
    expect(procs[0].args).toEqual(['dictate', 'en-AU'])
    await d.finish()
    const typer = procs.find((x) => x.args[0] === 'type-text')!
    expect(typer.typed).toBe('Hi Sara, thanks for the Gantt chart')
    expect(seen[0]).toBe('listen')
    expect(seen).toContain('done')
  })

  it('nowhere to type: it stays on the clipboard and the pill says so', async () => {
    const { run } = helpers([{ t: 'speech', final: true, startMs: 0, text: 'Hello.' }], { typed: false, copied: true })
    const { p, seen } = pill()
    const d = createDictation({ macHelper: 'mac', audioHelper: 'audio', settings: () => ({ on: true, key: 'fn', tidy: true }), locale: () => 'en-US', mic: () => 'USB-1', respell: (t) => t, pill: p, run, log: () => {} })
    d.begin(); await tick(); await d.finish()
    expect(seen.at(-1)).toMatch(/^note:Margin needs Accessibility/)
  })

  it('another key while held cancels: nothing is typed', async () => {
    const { run, procs } = helpers([{ t: 'speech', final: true, startMs: 0, text: 'Hello.' }])
    const { p } = pill()
    const d = createDictation({ macHelper: 'mac', audioHelper: 'audio', settings: () => ({ on: true, key: 'right-option', tidy: true }), locale: () => 'en-US', mic: () => null, respell: (t) => t, pill: p, run, log: () => {} })
    d.begin(); await tick(); d.cancel(); await d.finish()
    expect(procs.some((x) => x.args[0] === 'type-text')).toBe(false)
  })

  it("without Apple's speech, it says so and records nothing", () => {
    const { run, procs } = helpers([])
    const { p, seen } = pill()
    const d = createDictation({ macHelper: 'mac', audioHelper: 'audio', settings: () => ({ on: true, key: 'right-option', tidy: true }), locale: () => null, mic: () => null, respell: (t) => t, pill: p, run, log: () => {} })
    d.begin()
    expect(procs).toHaveLength(0)
    expect(seen[0]).toMatch(/^note:Dictation needs/)
  })

  it('the key watcher follows Settings: on, the chosen key, off', () => {
    const { run, procs } = helpers([])
    let cfg = { on: true, key: 'right-option' as const, tidy: true } as { on: boolean; key: 'right-option' | 'fn'; tidy: boolean }
    const d = createDictation({ macHelper: 'mac', audioHelper: 'audio', settings: () => cfg, locale: () => 'en-US', mic: () => null, respell: (t) => t, pill: pill().p, run, log: () => {} })
    d.apply(); d.apply()
    expect(procs.map((x) => x.args)).toEqual([['key-watch', 'right-option']])
    cfg = { ...cfg, key: 'fn' }; d.apply()
    expect(procs.at(-1)!.args).toEqual(['key-watch', 'fn'])
    cfg = { ...cfg, on: false }; d.apply()
    expect(procs).toHaveLength(2)
  })
})
