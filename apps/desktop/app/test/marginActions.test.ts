import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openStore, type Store } from '../src/main/store'
import { initMeetings } from '../src/main/meeting'
import { createMcp, MCP_TOOLS, type McpApp } from '../src/main/mcp/server'
import type { Llm } from '../src/main/notes/enhance'
import {
  actionsPrompt, briefFileName, briefMarkdown, createActionFinder, createActions, locateQuote, parseActions, type Actions,
} from '../src/main/margin/actions'
import { actionsMcp, actionTools } from '../src/main/margin/mcpActions'

const segs = [
  { startMs: 0, text: 'Okay, starting at the north gate.' },
  { startMs: 64_000, text: 'The padlock on bay four is snapped, we need a new one by Friday.' },
  { startMs: 90_000, text: 'Can the app show which bays were checked?' },
]

describe('parsing what the model found', () => {
  it('keeps checked quotes with their time and drops made-up ones', () => {
    const answer = [
      '```json',
      '{"type":"bug","title":"Replace the bay four padlock","detail":"It is snapped.","quote":"the padlock on bay four is snapped","owner":"","priority":"high"}',
      '{"type":"feature","title":"Show checked bays in the app","detail":"","quote":"a quote nobody said","priority":"urgent"}',
      'some chatter that is not JSON',
      '{"type":"meeting","title":"not a type"}',
      '{"type":"task","title":""}',
      '```',
    ].join('\n')
    const found = parseActions(answer, segs)
    expect(found).toHaveLength(2)
    expect(found[0]).toMatchObject({ type: 'bug', quote: 'the padlock on bay four is snapped', atMs: 64_000, owner: null, priority: 'high' })
    expect(found[1]).toMatchObject({ type: 'feature', quote: null, atMs: null, priority: 'normal' })
  })
  it('takes a JSON array, and NONE as nothing', () => {
    expect(parseActions('[{"type":"task","title":"Order a padlock"}]', segs)).toHaveLength(1)
    expect(parseActions('NONE', segs)).toEqual([])
  })
  it('places a quote whose end the model changed by its first words, across punctuation and case', () => {
    expect(locateQuote('THE PADLOCK on bay four is snapped, we need two by Monday', segs)).toBe(64_000)
    expect(locateQuote('north gate', segs)).toBe(0)
    expect(locateQuote('bay five', segs)).toBeNull()
  })
  it("the prompt leads with the notes and leaves the transcript out when it doesn't fit", () => {
    const p = actionsPrompt({ title: 'Walk', summary: '## Bay four\n- Lock snapped', mine: '', transcript: null, template: 'Site walk' })
    expect(p).toContain('<notes>\n## Bay four')
    expect(p).not.toContain('<transcript>')
    expect(p).toContain('"Site walk"')
  })
})

describe('actions store', () => {
  let store: Store, actions: Actions
  beforeEach(() => { store = openStore(':memory:'); initMeetings(store); actions = createActions(store, () => 1000) })

  it('a new extraction replaces untouched proposals and keeps what the person decided', () => {
    const changed = vi.fn()
    actions.onChange(changed)
    actions.replaceProposed('m1', [{ type: 'bug', title: 'Fix lock', detail: '' }, { type: 'task', title: 'Call Ada', detail: '' }])
    const [lock] = actions.forMeeting('m1')
    actions.setStatus(lock.id, 'approved', 'person')
    actions.add('m1', { type: 'task', title: 'Agent idea', detail: '' }, 'agent')
    actions.replaceProposed('m1', [{ type: 'bug', title: 'fix LOCK!', detail: 'again' }, { type: 'question', title: 'Budget?', detail: '' }])
    expect(actions.forMeeting('m1').map((a) => `${a.title}:${a.status}:${a.source}`)).toEqual(['Fix lock:approved:extracted', 'Agent idea:proposed:agent', 'Budget?:proposed:extracted'])
    expect(changed).toHaveBeenCalledWith('m1')
  })

  it('an agent can only move approved work forward', () => {
    const p = actions.add('m1', { type: 'bug', title: 'x', detail: '' }, 'extracted')
    expect(() => actions.setStatus(p.id, 'in_progress', 'agent')).toThrow('not-allowed')
    actions.setStatus(p.id, 'approved', 'person')
    expect(() => actions.setStatus(p.id, 'approved', 'agent')).toThrow('not-allowed')
    expect(actions.setStatus(p.id, 'in_pr', 'agent', { prUrl: 'https://github.com/o/r/pull/1' })).toMatchObject({ status: 'in_pr', prUrl: 'https://github.com/o/r/pull/1' })
    expect(actions.setStatus(p.id, 'done', 'agent')).toMatchObject({ status: 'done', prUrl: 'https://github.com/o/r/pull/1' })
    actions.setStatus(p.id, 'dismissed', 'person')
    expect(() => actions.setStatus(p.id, 'in_progress', 'agent')).toThrow('not-allowed')
  })

  it('edits are checked', () => {
    const p = actions.add('m1', { type: 'bug', title: 'x', detail: '' }, 'person')
    expect(actions.edit(p.id, { title: 'Fix the lock', repo: 'acme/patrol-app', priority: 'high' })).toMatchObject({ title: 'Fix the lock', repo: 'acme/patrol-app', priority: 'high' })
    expect(() => actions.edit(p.id, { title: '  ' })).toThrow('bad-edit')
  })
})

describe('finding actions after the notes', () => {
  it('reads the notes and transcript, and stores what it found', async () => {
    const store = openStore(':memory:'); initMeetings(store)
    const m = store.createMeeting({ title: 'Walk', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'done' })
    store.setNotes(m.id, { mine: '', enhanced: '## Bay four\n- Padlock snapped' })
    store.addSegments([{ meetingId: m.id, track: 'them', startMs: 64_000, endMs: 66_000, text: 'The padlock on bay four is snapped.', speaker: null }])
    const actions = createActions(store)
    const prompts: string[] = []
    const llm: Llm = { contextSize: 32_000, count: async (xs) => xs.map((x) => x.length / 4), chat: async (p) => { prompts.push(p); return '{"type":"bug","title":"Replace padlock","detail":"","quote":"padlock on bay four is snapped"}' } }
    const finder = createActionFinder({ store, actions, queue: { enqueue: vi.fn() }, model: { llm: async () => llm as never }, log: () => {} })
    await finder.find(m.id, llm)
    expect(prompts[0]).toContain('<transcript>')
    expect(actions.forMeeting(m.id)).toMatchObject([{ title: 'Replace padlock', atMs: 64_000, status: 'proposed' }])
  })
  it('schedules as a background job, once per meeting at a time', () => {
    const store = openStore(':memory:'); initMeetings(store)
    const enqueue = vi.fn((_job: unknown, _kind: string, _id?: string) => new Promise<void>(() => {}))
    const finder = createActionFinder({ store, actions: createActions(store), queue: { enqueue }, model: { llm: vi.fn() }, log: () => {} })
    finder.schedule('m1'); finder.schedule('m1')
    expect(enqueue).toHaveBeenCalledTimes(1)
    expect(enqueue.mock.calls[0][1]).toBe('folder')
  })
})

describe('brief', () => {
  it('lists only approved work, with evidence and how to report back', () => {
    const store = openStore(':memory:'); initMeetings(store)
    const actions = createActions(store)
    const m = { id: 'm1', title: 'Acme client call', startedAt: Date.parse('2026-11-25T01:00:00Z'), attendees: [{ name: 'Ada Example', email: 'ada@acme.com' }] }
    actions.add('m1', { type: 'bug', title: 'Login fails on SSO', detail: 'Since Monday.', quote: 'login fails', atMs: 125_000, priority: 'high' }, 'extracted', 'approved')
    actions.add('m1', { type: 'feature', title: 'Secret proposal', detail: '' }, 'extracted')
    const md = briefMarkdown(m, '## Summary\n- Renewal is on track', actions.forMeeting('m1'))
    expect(md).toContain('### 1. [Bug] Login fails on SSO')
    expect(md).toContain('> "login fails" (at 02:05)')
    expect(md).toContain('Ada Example <ada@acme.com>')
    expect(md).not.toContain('Secret proposal')
    expect(md).toContain('## Meeting notes')
    expect(briefFileName(m)).toBe('briefs/2026-11-25-acme-client-call.md')
  })
})

describe('MCP tools on Yogurt\'s server', () => {
  let store: Store, actions: Actions, meetingId: string, changes: boolean
  const mcp = () => createMcp({ store, enabled: () => true, changesEnabled: () => changes, me: () => 'Sam', version: '0', app: {} as McpApp, audio: async () => [], log: () => {}, extra: actionsMcp(actions) })
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await mcp().handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) as { result: { content: Array<{ text: string }>; isError?: boolean } }
    return { text: r.result.content[0].text, isError: !!r.result.isError }
  }
  beforeEach(() => {
    store = openStore(':memory:'); initMeetings(store); actions = createActions(store); changes = true
    meetingId = store.createMeeting({ title: 'Acme call', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'done' }).id
  })

  it("lists Yogurt's tools and Margin's, without changing Yogurt's own list", async () => {
    const r = await mcp().handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) as { result: { tools: Array<{ name: string }> } }
    const names = r.result.tools.map((t) => t.name)
    expect(names).toEqual([...MCP_TOOLS.map((t) => t.name), ...actionTools.map((t) => t.name)])
  })

  it('never shows proposals as work, and shows them for review', async () => {
    const p = actions.add(meetingId, { type: 'bug', title: 'Proposed only', detail: '' }, 'extracted')
    expect((await call('list_actions')).text).toMatch(/No open actions/)
    expect((await call('mark_action', { action_id: p.id, status: 'in_progress' }))).toMatchObject({ isError: true })
    const review = await call('review_actions', { id: meetingId })
    expect(review.text).toMatch(/^NOT approved yet/)
    expect(review.text).toContain('Proposed only')
  })

  it('approve, list, brief, then report progress with a PR', async () => {
    const p = actions.add(meetingId, { type: 'bug', title: 'Fix SSO', detail: '' }, 'extracted')
    expect(JSON.parse((await call('approve_actions', { action_ids: [p.id, 'nope'], decision: 'approve' })).text)).toEqual({ approved: [p.id], not_proposals: ['nope'] })
    expect(JSON.parse((await call('list_actions')).text)).toMatchObject([{ id: p.id, status: 'approved', meeting: 'Acme call' }])
    expect((await call('get_brief', { id: meetingId })).text).toMatch(/^Suggested file: briefs\/1970-01-01-acme-call\.md/)
    expect((await call('mark_action', { action_id: p.id, status: 'in_pr' })).text).toMatch(/needs pr_url/)
    expect((await call('mark_action', { action_id: p.id, status: 'in_pr', pr_url: 'javascript:x' })).text).toMatch(/https link/)
    expect(JSON.parse((await call('mark_action', { action_id: p.id, status: 'in_pr', pr_url: 'https://github.com/o/r/pull/9' })).text)).toMatchObject({ status: 'in_pr', pr_url: 'https://github.com/o/r/pull/9' })
    expect((await call('mark_action', { action_id: p.id, status: 'approved' }))).toMatchObject({ isError: true })
  })

  it("changes need Yogurt's \"Let AI apps make changes\"; reading doesn't", async () => {
    changes = false
    const p = actions.add(meetingId, { type: 'bug', title: 'x', detail: '' }, 'extracted', 'approved')
    expect((await call('list_actions')).isError).toBe(false)
    for (const [name, args] of [['mark_action', { action_id: p.id, status: 'done' }], ['propose_action', { id: meetingId, type: 'task', title: 'y' }], ['approve_actions', { action_ids: [p.id], decision: 'approve' }]] as const) {
      expect((await call(name, args)).text).toMatch(/not change them/)
    }
  })

  it('an agent proposal waits for the person', async () => {
    const r = await call('propose_action', { id: meetingId, type: 'task', title: 'Add a test for SSO', detail: 'Found while fixing it' })
    expect(r.text).toMatch(/^Proposed for the person to approve/)
    expect(actions.forMeeting(meetingId)).toMatchObject([{ status: 'proposed', source: 'agent' }])
  })

  it('a trashed meeting has no actions for agents', async () => {
    const p = actions.add(meetingId, { type: 'bug', title: 'x', detail: '' }, 'extracted', 'approved')
    store.trashMeeting(meetingId)
    expect((await call('list_actions')).text).toMatch(/No open actions/)
    expect((await call('mark_action', { action_id: p.id, status: 'done' })).isError).toBe(true)
  })
})

describe('actions over iCloud', async () => {
  const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { actionsPath, ingest, startIcloudSync } = await import('../src/main/margin/icloudSync')
  let store: Store, actions: Actions, root: string, meetingId: string
  beforeEach(() => {
    store = openStore(':memory:'); initMeetings(store); actions = createActions(store)
    root = mkdtempSync(join(tmpdir(), 'margin-act-'))
    meetingId = store.createMeeting({ title: 'Walk', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'done' }).id
    return () => rmSync(root, { recursive: true, force: true })
  })
  const deps = () => ({ store, root, now: () => 1, log: () => {}, ops: { notesRewrite: () => {} }, importRecording: vi.fn(), actions })
  const op = (name: string, body: object) => {
    mkdirSync(join(root, 'phones/iphone-1/ops'), { recursive: true })
    writeFileSync(join(root, 'phones/iphone-1/ops', name), JSON.stringify(body))
  }

  it('publishes every meeting with actions on the first pass, then what changes', async () => {
    const a = actions.add(meetingId, { type: 'bug', title: 'Fix lock', detail: '' }, 'extracted')
    const s = startIcloudSync(deps(), 60_000)
    await s.kick()
    expect(JSON.parse(readFileSync(actionsPath(root, meetingId), 'utf8'))).toMatchObject({ meetingId, actions: [{ id: a.id, status: 'proposed' }] })
    actions.setStatus(a.id, 'approved', 'person')
    await s.kick()
    s.stop()
    expect(JSON.parse(readFileSync(actionsPath(root, meetingId), 'utf8')).actions[0].status).toBe('approved')
  })

  it("applies the phone's decisions and edits, but never an agent's statuses", async () => {
    const a = actions.add(meetingId, { type: 'bug', title: 'Fix lock', detail: '' }, 'extracted')
    const b = actions.add(meetingId, { type: 'task', title: 'Call Ada', detail: '' }, 'extracted')
    op('1764037000000-a.json', { kind: 'setAction', meetingId, actionId: a.id, status: 'approved', title: 'Replace the bay four lock', repo: 'acme/patrol' })
    op('1764037000001-b.json', { kind: 'setAction', meetingId, actionId: b.id, status: 'in_pr' })
    op('1764037000002-c.json', { kind: 'setAction', meetingId: 'other', actionId: b.id, status: 'dismissed' })
    op('1764037000003-d.json', { kind: 'setAction', meetingId, actionId: 'gone', status: 'approved' })
    expect((await ingest(deps())).applied).toBe(4)
    expect(actions.get(a.id)).toMatchObject({ status: 'approved', title: 'Replace the bay four lock', repo: 'acme/patrol' })
    expect(actions.get(b.id)?.status).toBe('proposed')
  })

  it('reads the fixture op the phone writes', async () => {
    const a = actions.add(meetingId, { type: 'bug', title: 'Fix lock', detail: '' }, 'extracted')
    const fx = JSON.parse(readFileSync(join(__dirname, '../../../../packages/sync-fixtures/op-setAction.json'), 'utf8'))
    op('1764037000000-a.json', { ...fx, meetingId, actionId: a.id })
    await ingest(deps())
    expect(actions.get(a.id)?.status).toBe(fx.status)
  })
})
