import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../src/main/store'
import { initMeetings } from '../src/main/meeting'
import { enhance, enhancePrompt, type Llm } from '../src/main/notes/enhance'
import { ingest } from '../src/main/margin/icloudSync'
import { createTemplates, templateOf } from '../src/main/margin/templates'

const FIXTURES = join(__dirname, '..', '..', '..', '..', 'packages', 'sync-fixtures')
const fixture = (name: string) => JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'))
const words = (s: string) => s.split(/\s+/).filter(Boolean).length

describe('enhancePrompt with a note type', () => {
  const base = { title: 'Walk', attendees: [], mine: '', transcript: 'Audio: the bay four lock is broken', language: 'English' }
  it('leaves the prompt exactly as Yogurt writes it without one', () => {
    expect(enhancePrompt({ ...base, template: '  ' })).toBe(enhancePrompt(base))
  })
  it('adds the instruction after the defaults and before a one-off rewrite note', () => {
    const p = enhancePrompt({ ...base, template: 'One section per location.', note: 'Make it shorter' })
    const shape = p.indexOf('The shape, with made-up placeholders'), t = p.indexOf('"One section per location."'), n = p.indexOf('"Make it shorter"')
    expect(shape).toBeGreaterThan(0)
    expect(t).toBeGreaterThan(shape)
    expect(n).toBeGreaterThan(t)
    expect(p).toContain('This is a kind of note with its own shape')
  })
  it('keeps a long template whole (a rewrite note is cut at 240)', () => {
    const long = 'x'.repeat(600)
    expect(enhancePrompt({ ...base, template: long })).toContain(long)
  })
})

describe('enhance with a note type', () => {
  it('does not ask for a "## Next steps" the type did not want', async () => {
    const prompts: string[] = []
    const llm: Llm = { contextSize: 100_000, count: async (xs) => xs.map(words), chat: async (p) => { prompts.push(p); return '## North gate\n- Lock broken on bay four' } }
    const segments = [{ id: 1, meetingId: 'm', track: 'them' as const, startMs: 0, endMs: 1000, text: 'the bay four lock is broken', speaker: null }]
    const plain = await enhance({ meeting: { title: 'Walk', attendees: [] }, mine: '', segments, language: 'en' }, llm, () => {})
    expect(prompts).toHaveLength(2) // Yogurt asks again for next steps
    prompts.length = 0
    const typed = await enhance({ meeting: { title: 'Walk', attendees: [] }, mine: '', segments, language: 'en', template: 'One section per location.' }, llm, () => {})
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('"One section per location."')
    expect(typed).toBe(plain)
  })
})

describe('templates store', () => {
  let store: Store
  beforeEach(() => { store = openStore(':memory:'); initMeetings(store) })

  it('checks what a phone sends', () => {
    expect(templateOf(fixture('upload-meeting.json').template)).toMatchObject({ id: 'site-walk', name: 'Site walk' })
    expect(templateOf({ id: '../x', instruction: 'a' })).toBeUndefined()
    expect(templateOf({ id: 'a' })).toBeUndefined()
    expect(templateOf('nope')).toBeUndefined()
    expect(templateOf({ id: 'a', instruction: 'y'.repeat(5000) })!.instruction).toHaveLength(2000)
  })

  it('sets, reports a change, and clears', () => {
    const t = createTemplates(store)
    expect(t.instruction('m1')).toBeUndefined()
    expect(t.set('m1', { id: 'a', name: 'A', instruction: 'Do A' })).toBe(true)
    expect(t.set('m1', { id: 'a', name: 'A', instruction: 'Do A' })).toBe(false)
    expect(t.instruction('m1')).toBe('Do A')
    expect(t.set('m1', undefined)).toBe(true)
    expect(t.get('m1')).toBeUndefined()
    // made twice (every start): the table is there once
    expect(createTemplates(store).get('m1')).toBeUndefined()
  })
})

describe('iCloud ingest with note types', () => {
  let store: Store, root: string
  beforeEach(() => { store = openStore(':memory:'); initMeetings(store); root = mkdtempSync(join(tmpdir(), 'margin-tpl-')) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))
  const MEETING = fixture('upload-meeting.json').id as string

  it("stores a recording's note type before importing it, so its first notes use it", async () => {
    const templates = createTemplates(store)
    const dir = join(root, 'phones/iphone-1/recordings', MEETING)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'audio.wav'), 'RIFF')
    writeFileSync(join(dir, 'meeting.json'), JSON.stringify(fixture('upload-meeting.json')))
    let seenAtImport: string | undefined
    const importRecording = vi.fn(async () => { seenAtImport = templates.instruction(MEETING) })
    await ingest({ store, root, now: () => 1, log: () => {}, ops: { notesRewrite: () => {} }, importRecording, templates })
    expect(seenAtImport).toContain('walk around a site')
  })

  it('a setTemplate op changes the type and writes the notes again, once', async () => {
    const templates = createTemplates(store), writeAgain = vi.fn()
    store.createMeeting({ title: 'Walk', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'done' }, MEETING)
    mkdirSync(join(root, 'phones/iphone-1/ops'), { recursive: true })
    writeFileSync(join(root, 'phones/iphone-1/ops/1764037000000-a.json'), JSON.stringify(fixture('op-setTemplate.json')))
    writeFileSync(join(root, 'phones/iphone-1/ops/1764037000001-b.json'), JSON.stringify(fixture('op-setTemplate.json')))
    writeFileSync(join(root, 'phones/iphone-1/ops/1764037000002-c.json'), JSON.stringify({ kind: 'setTemplate', meetingId: 'gone-meeting', template: fixture('op-setTemplate.json').template }))
    const r = await ingest({ store, root, now: () => 1, log: () => {}, ops: { notesRewrite: () => {} }, importRecording: vi.fn(), templates, writeAgain })
    expect(r.applied).toBe(3)
    expect(templates.get(MEETING)?.id).toBe('incident-debrief')
    expect(writeAgain).toHaveBeenCalledTimes(1)
    expect(writeAgain).toHaveBeenCalledWith(MEETING)
    expect(JSON.parse(readFileSync(join(root, 'desktop/acks/iphone-1.json'), 'utf8')).lastOp).toBe('1764037000002-c.json')
  })

  it('a plain meeting (no instruction) clears the type', async () => {
    const templates = createTemplates(store), writeAgain = vi.fn()
    store.createMeeting({ title: 'Walk', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'done' }, MEETING)
    templates.set(MEETING, { id: 'site-walk', name: 'Site walk', instruction: 'x' })
    mkdirSync(join(root, 'phones/iphone-1/ops'), { recursive: true })
    writeFileSync(join(root, 'phones/iphone-1/ops/1764037000000-a.json'), JSON.stringify({ kind: 'setTemplate', meetingId: MEETING }))
    await ingest({ store, root, now: () => 1, log: () => {}, ops: { notesRewrite: () => {} }, importRecording: vi.fn(), templates, writeAgain })
    expect(templates.get(MEETING)).toBeUndefined()
    expect(writeAgain).toHaveBeenCalledWith(MEETING)
  })
})
