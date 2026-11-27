import { beforeEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from '../src/main/store'
import { initMeetings } from '../src/main/meeting'
import { createMcp, type McpApp } from '../src/main/mcp/server'
import { createTags, normalizeTag, type Tags } from '../src/main/margin/tags'
import { mergeExtras, tagsMcp } from '../src/main/margin/mcpTags'
import { actionsMcp } from '../src/main/margin/mcpActions'
import { createActions } from '../src/main/margin/actions'

let store: Store, tags: Tags
const meeting = (title: string, startedAt = 1) => store.createMeeting({ title, startedAt, endedAt: startedAt + 1, eventId: null, app: null, attendees: [], state: 'done' }).id
beforeEach(() => { store = openStore(':memory:'); initMeetings(store); tags = createTags(store) })

describe('tags', () => {
  it('are tidied: lowercase, dashes, no hash', () => {
    expect(normalizeTag('#Client Acme')).toBe('client-acme')
    expect(normalizeTag('  site_walk/Bay 4 ')).toBe('site-walk-bay-4')
    expect(normalizeTag('###')).toBeNull()
    expect(normalizeTag('Café')).toBe('café')
  })
  it('set replaces, without repeats, and keeps the order they were first added', () => {
    const a = meeting('Walk')
    expect(tags.set(a, ['#Site', 'client acme', 'site'])).toEqual(['site', 'client-acme'])
    expect(tags.set(a, ['client-acme', 'urgent'])).toEqual(['client-acme', 'urgent'])
    expect(tags.set(a, Array.from({ length: 20 }, (_, i) => `t${i}`))).toHaveLength(12)
  })
  it('counts and lists notes per tag, newest first, leaving the Trash out', () => {
    const a = meeting('Old', 1), b = meeting('New', 2), c = meeting('Binned', 3)
    for (const id of [a, b, c]) tags.set(id, ['client-acme'])
    tags.set(b, ['client-acme', 'urgent'])
    store.trashMeeting(c, 5)
    expect(tags.all()).toEqual([{ tag: 'client-acme', count: 2 }, { tag: 'urgent', count: 1 }])
    expect(tags.meetings('#Client Acme').map((m) => m.title)).toEqual(['New', 'Old'])
  })
  it("are on Yogurt's MCP server next to the action tools", async () => {
    const id = meeting('Acme call')
    const mcp = createMcp({ store, enabled: () => true, changesEnabled: () => true, me: () => '', version: '0', app: {} as McpApp, audio: async () => [], log: () => {},
      extra: mergeExtras(actionsMcp(createActions(store)), tagsMcp(tags)) })
    const call = async (name: string, args: object = {}) => ((await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })) as { result: { content: Array<{ text: string }> } }).result.content[0].text
    expect(JSON.parse(await call('set_tags', { id, tags: ['Client Acme'] }))).toEqual({ id, tags: ['client-acme'] })
    expect(JSON.parse(await call('list_tags'))).toEqual([{ tag: 'client-acme', count: 1 }])
    expect(await call('list_actions')).toMatch(/No open actions/)
  })
})
