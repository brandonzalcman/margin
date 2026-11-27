import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../src/main/store'
import { initMeetings } from '../src/main/meeting'
import { FROM_IPHONE, notesHash } from '../src/main/companion/records'
import { draftOf, meetingOf } from '../src/main/companion/handlers'
import { ingest, publish, recordPath, startIcloudSync, type IcloudDeps } from '../src/main/margin/icloudSync'

const FIXTURES = join(__dirname, '..', '..', '..', '..', 'packages', 'sync-fixtures')
const fixture = (name: string) => JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'))
const MEETING = fixture('upload-meeting.json').id as string

let store: Store, root: string
beforeEach(() => { store = openStore(':memory:'); initMeetings(store); root = mkdtempSync(join(tmpdir(), 'margin-icloud-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const base = { endedAt: 2000, eventId: null, app: null, attendees: [], state: 'done' as const }
const deps = (over: Partial<IcloudDeps> = {}): IcloudDeps => ({
  store, root, now: () => 9000, log: () => {},
  importRecording: vi.fn(async () => {}),
  ops: { notesRewrite: (id, mine) => store.setNotes(id, { mine }) },
  ...over,
})
const readRecord = (entity: string, id: string) => JSON.parse(readFileSync(recordPath(root, entity, id), 'utf8'))
const phone = (device = 'iphone-1') => join(root, 'phones', device)
const writeOp = (name: string, op: unknown, device?: string) => {
  mkdirSync(join(phone(device), 'ops'), { recursive: true })
  writeFileSync(join(phone(device), 'ops', name), JSON.stringify(op))
}

describe('shared fixtures', () => {
  it('notes hashes match the ones the iPhone checks against', () => {
    for (const { text, hash } of fixture('notes-hash.json')) expect(notesHash(text)).toBe(hash)
  })
  it('the upload meeting and draft pass the companion validators unchanged', () => {
    expect(meetingOf(fixture('upload-meeting.json'))).toMatchObject({ id: MEETING, titleSource: 'typed', language: 'en' })
    expect(draftOf(fixture('draft.json')).transcript).toHaveLength(2)
  })
})

describe('publish (Mac → phone)', () => {
  it('writes each changed record and a manifest, then only what changed after the cursor', async () => {
    const m = store.createMeeting({ ...base, title: 'Standup', startedAt: 1000 })
    store.setNotes(m.id, { mine: 'hello' })
    expect(await publish(deps())).toBeGreaterThanOrEqual(2)
    expect(readRecord('meeting', m.id).record.title).toBe('Standup')
    expect(readRecord('notes', m.id).record).toMatchObject({ mine: 'hello', mineHash: notesHash('hello') })
    const manifest = JSON.parse(readFileSync(join(root, 'desktop', 'manifest.json'), 'utf8'))
    expect(manifest).toMatchObject({ format: 1, at: 9000 })
    expect(await publish(deps())).toBe(0)
    store.setNotes(m.id, { mine: 'hello again' })
    expect(await publish(deps())).toBe(1)
    expect(readRecord('notes', m.id).record.mine).toBe('hello again')
  })

  it('a meeting deleted for good becomes a tombstone', async () => {
    const m = store.createMeeting({ ...base, title: 'Gone soon', startedAt: 1000 })
    await publish(deps())
    store.db.prepare('DELETE FROM meetings WHERE id = ?').run(m.id)
    await publish(deps())
    expect(readRecord('meeting', m.id)).toEqual({ entity: 'meeting', id: m.id, deleted: true })
  })

  it('a new log epoch (database replaced) republishes from the start', async () => {
    const m = store.createMeeting({ ...base, title: 'Kept', startedAt: 1000 })
    await publish(deps())
    rmSync(join(root, 'desktop'), { recursive: true })
    store.db.prepare("UPDATE companion_meta SET value = 'new-epoch' WHERE key = 'epoch'").run()
    expect(await publish(deps())).toBeGreaterThan(0)
    expect(readRecord('meeting', m.id).record.title).toBe('Kept')
  })
})

describe('ingest (phone → Mac)', () => {
  it('applies a setMine op through applyOp, acks it, and never applies it twice', async () => {
    store.createMeeting({ ...base, title: 'Site walk', startedAt: 1000 }, MEETING)
    writeOp('1764037000000-a.json', fixture('op-setMine.json'))
    expect(await ingest(deps())).toEqual({ imported: 0, applied: 1 })
    expect(store.notes(MEETING).mine).toBe(fixture('op-setMine.json').text)
    expect(JSON.parse(readFileSync(join(root, 'desktop', 'acks', 'iphone-1.json'), 'utf8')).lastOp).toBe('1764037000000-a.json')
    store.setNotes(MEETING, { mine: 'typed on the Mac' })
    expect(await ingest(deps())).toEqual({ imported: 0, applied: 0 })
    expect(store.notes(MEETING).mine).toBe('typed on the Mac')
  })

  it('keeps both texts when both sides edited (Yogurt merge)', async () => {
    store.createMeeting({ ...base, title: 'Site walk', startedAt: 1000 }, MEETING)
    store.setNotes(MEETING, { mine: 'desk text' })
    writeOp('1764037000000-a.json', fixture('op-setMine.json'))
    await ingest(deps())
    expect(store.notes(MEETING).mine).toBe('desk text' + FROM_IPHONE + fixture('op-setMine.json').text)
  })

  it('skips ops that can never apply and stops at one that must wait', async () => {
    store.createMeeting({ ...base, title: 'Site walk', startedAt: 1000 }, MEETING)
    writeOp('1764037000000-a.json', { kind: 'rename', meetingId: 'no-such-meeting', title: 'x' })
    writeOp('1764037000001-b.json', { kind: 'nonsense', meetingId: MEETING })
    mkdirSync(join(phone(), 'ops'), { recursive: true })
    writeFileSync(join(phone(), 'ops', '1764037000002-c.json'), '{ half a fi')
    writeOp('1764037000003-d.json', { kind: 'trash', meetingId: MEETING })
    writeOp('1764037000004-e.json', { kind: 'rename', meetingId: MEETING, title: 'Later' })
    const blocked = deps({ ops: { notesRewrite: () => {}, trashBlocked: () => true } })
    expect(await ingest(blocked)).toEqual({ imported: 0, applied: 0 })
    expect(store.meeting(MEETING)?.title).toBe('Site walk')
    // unblocked: the trash and the rename after it go in
    expect(await ingest(deps())).toEqual({ imported: 0, applied: 2 })
    expect(store.meeting(MEETING)?.trashedAt).toBeDefined()
  })

  it('imports a finished recording from a copy, leaving the phone its file; an unfinished one waits', async () => {
    const dir = join(phone(), 'recordings', MEETING)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'audio.wav'), 'RIFF')
    writeFileSync(join(dir, 'draft.json'), JSON.stringify(fixture('draft.json')))
    const importRecording = vi.fn(async (_m: unknown, path: string, _d: unknown) => { expect(existsSync(path)).toBe(true); expect(path).not.toContain(root) })
    expect(await ingest(deps({ importRecording }))).toEqual({ imported: 0, applied: 0 })
    writeFileSync(join(dir, 'meeting.json'), JSON.stringify(fixture('upload-meeting.json')))
    expect(await ingest(deps({ importRecording }))).toEqual({ imported: 1, applied: 0 })
    expect(importRecording.mock.calls[0][0]).toMatchObject({ id: MEETING, title: 'Site walk, Docklands' })
    expect(importRecording.mock.calls[0][2]).toMatchObject({ myNotes: fixture('draft.json').myNotes })
    expect(existsSync(join(dir, 'audio.wav'))).toBe(true)
  })

  it('ignores folders that are not device or meeting ids', async () => {
    mkdirSync(join(root, 'phones', '..weird name'), { recursive: true })
    expect(await ingest(deps())).toEqual({ imported: 0, applied: 0 })
  })
})

describe('startIcloudSync', () => {
  it('does nothing until the container folder exists', async () => {
    const missing = join(root, 'not-yet')
    store.createMeeting({ ...base, title: 'Waiting', startedAt: 1000 })
    const s = startIcloudSync(deps({ root: missing }), 60_000)
    await s.kick()
    s.stop()
    expect(existsSync(missing)).toBe(false)
  })
  it('publishes on kick when the folder is there', async () => {
    const m = store.createMeeting({ ...base, title: 'Kicked', startedAt: 1000 })
    const s = startIcloudSync(deps(), 60_000)
    await s.kick()
    s.stop()
    expect(readRecord('meeting', m.id).record.title).toBe('Kicked')
  })
})
