// Margin: sync with the iPhone app through Margin's iCloud Drive folder (docs/icloud-sync.md). A second transport for
// Yogurt's companion protocol: the same change log (changesSince), the same phone edits (applyOp) and the same phone
// recording import (importPhoneRecording), carried as files instead of over the local network.
//
// One writer per file: this computer writes desktop/, each phone writes only phones/<its id>/.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Store } from '../store'
import { applyOp, changesSince, PAGE_MAX, type Change, type OpDeps } from '../companion/records'
import { draftOf, meetingOf, opOf, type PhoneDraft, type UploadMeeting } from '../companion/handlers'
import { templateOf, type Templates } from './templates'
import type { Action, ActionStatus, Actions } from './actions'

export const FORMAT = 1
export const CONTAINER = 'iCloud~app~margin'
/** The container's Documents folder on this Mac; it appears once the iPhone app has made it (MARGIN_ICLOUD_DIR: tests) */
export const icloudRoot = (env: Record<string, string | undefined> = process.env): string =>
  env.MARGIN_ICLOUD_DIR ?? join(homedir(), 'Library', 'Mobile Documents', CONTAINER, 'Documents')

const DEVICE_ID = /^[\w-]{1,64}$/
const OP_FILE = /^\d{13}-[\w-]{1,64}\.json$/

export type IcloudDeps = {
  store: Store
  root: string
  importRecording: (meeting: UploadMeeting, audioPath: string, draft: PhoneDraft) => Promise<void>
  ops: Omit<OpDeps, 'nowMs'> & { trashBlocked?: (meetingId: string) => boolean }
  now: () => number
  log: (...parts: unknown[]) => void
  /** Margin note types: kept per meeting; a change writes its notes again ("Write again") */
  templates?: Templates
  writeAgain?: (meetingId: string) => void
  /** Margin action items: published for the phone to review, approved or dismissed there */
  actions?: Actions
}

const getMeta = (store: Store, key: string): string | undefined => {
  const v = store.db.prepare('SELECT value FROM companion_meta WHERE key = ?').get(key)?.value
  return v == null ? undefined : String(v)
}
const setMeta = (store: Store, key: string, value: string) =>
  store.db.prepare('INSERT OR REPLACE INTO companion_meta (key, value) VALUES (?, ?)').run(key, value)

/** Written next to the target then renamed in, so iCloud (and the phone) never sees half a file */
async function writeJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true })
  const tmp = join(dirname(path), `.${randomUUID()}.tmp`)
  await writeFile(tmp, JSON.stringify(value))
  await rename(tmp, path)
}
const readJson = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'))
const dirs = async (path: string): Promise<string[]> =>
  existsSync(path) ? (await readdir(path, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name) : []

export const recordPath = (root: string, entity: string, id: string) => join(root, 'desktop', 'records', entity, `${encodeURIComponent(id)}.json`)

/** Mac → phone: every change after the saved cursor rewrites its record file. A new log epoch republishes everything. */
export async function publish(d: Pick<IcloudDeps, 'store' | 'root' | 'now'>): Promise<number> {
  const { store, root } = d
  let since = Number(getMeta(store, 'icloud_cursor') ?? 0)
  let page = changesSince(store, since, PAGE_MAX)
  if (getMeta(store, 'icloud_epoch') !== page.epoch) {
    since = 0
    page = changesSince(store, 0, PAGE_MAX)
    setMeta(store, 'icloud_epoch', page.epoch)
  }
  let written = 0
  for (;;) {
    for (const c of page.changes) { await writeJson(recordPath(root, c.entity, c.id), c satisfies Change); written++ }
    since = page.cursor
    setMeta(store, 'icloud_cursor', String(since))
    if (!page.more) break
    page = changesSince(store, since, PAGE_MAX)
  }
  if (written || !existsSync(join(root, 'desktop', 'manifest.json')))
    await writeJson(join(root, 'desktop', 'manifest.json'), { format: FORMAT, epoch: page.epoch, cursor: since, at: d.now() })
  return written
}

/** An error code from applyOp or the validators: these ops can never apply, so they are passed over */
const SKIP = new Set(['gone', 'bad-op', 'bad-request'])

/** Phone → Mac: its finished recordings are imported, then its ops applied in order. Safe to run again at any time. */
export async function ingest(d: IcloudDeps, importing = new Set<string>()): Promise<{ imported: number; applied: number }> {
  let imported = 0, applied = 0
  for (const device of await dirs(join(d.root, 'phones'))) {
    if (!DEVICE_ID.test(device)) continue
    const base = join(d.root, 'phones', device)

    // recordings first: an op can be about a meeting the phone recorded
    for (const id of await dirs(join(base, 'recordings'))) {
      if (!DEVICE_ID.test(id) || importing.has(id) || d.store.meeting(id)) continue
      const dir = join(base, 'recordings', id)
      // meeting.json is written last: without it the phone (or iCloud) isn't done with this folder
      if (!existsSync(join(dir, 'meeting.json')) || !existsSync(join(dir, 'audio.wav'))) continue
      importing.add(id)
      const tmp = join(tmpdir(), `margin-icloud-${randomUUID()}.wav`)
      try {
        const body = await readJson(join(dir, 'meeting.json'))
        const meeting = meetingOf(body)
        if (meeting.id !== id) throw new Error('bad-request')
        // before the import: its notes are written right after, with the note type
        d.templates?.set(id, templateOf((body as Record<string, unknown>).template))
        const draftFile = join(dir, 'draft.json')
        const draft = draftOf(existsSync(draftFile) ? (await readJson(draftFile)) as Record<string, unknown> : {})
        // the import moves its audio: it gets a copy, the phone's file stays the phone's
        await copyFile(join(dir, 'audio.wav'), tmp)
        await d.importRecording(meeting, tmp, draft)
        imported++
        d.log('MARGIN icloud', 'imported', id)
      } catch (err) {
        d.log('MARGIN icloud', 'import failed', id, (err as Error)?.message ?? 'error')
      } finally {
        importing.delete(id)
        await rm(tmp, { force: true }).catch(() => {})
      }
    }

    const ackKey = `icloud_ack:${device}`
    const last = getMeta(d.store, ackKey) ?? ''
    const opsDir = join(base, 'ops')
    const names = existsSync(opsDir) ? (await readdir(opsDir)).filter((n) => OP_FILE.test(n) && n > last).sort() : []
    let acked = last
    for (const name of names) {
      let stop = false
      try {
        const body = (await readJson(join(opsDir, name))) as Record<string, unknown>
        if (body?.kind === 'setTemplate') { setTemplate(d, body); applied++; acked = name; continue }
        if (body?.kind === 'setAction') { setAction(d, body); applied++; acked = name; continue }
        const op = opOf(body)
        if (op.kind === 'trash' && d.ops.trashBlocked?.(op.meetingId)) stop = true
        else { applyOp(d.store, op, { ...d.ops, nowMs: d.now }); applied++ }
      } catch (err) {
        const code = err instanceof SyntaxError ? 'bad-request' : (err as Error)?.message
        // recording or busy (or anything unexpected): this op waits for the next pass, and so do the ones after it
        if (!SKIP.has(code)) stop = true
        else d.log('MARGIN icloud', 'op skipped', name, code)
      }
      if (stop) break
      acked = name
    }
    if (acked !== last) {
      setMeta(d.store, ackKey, acked)
      await writeJson(join(d.root, 'desktop', 'acks', `${device}.json`), { lastOp: acked, at: d.now() })
    }
  }
  return { imported, applied }
}

/** Margin's own op: the phone changed a note's type. Its notes are written again with the new one. */
function setTemplate(d: IcloudDeps, body: Record<string, unknown>) {
  const meetingId = typeof body.meetingId === 'string' ? body.meetingId : ''
  if (!d.templates || !d.store.meeting(meetingId)) return
  // a template without an instruction (a plain meeting) clears it
  const t = templateOf(body.template)
  if (d.templates.set(meetingId, t)) d.writeAgain?.(meetingId)
}

/** What the person may set from the phone: a decision on a proposal, or "done" for one they did themselves */
const PHONE_STATUSES: ReadonlySet<string> = new Set<ActionStatus>(['proposed', 'approved', 'dismissed', 'done'])

/** Margin's own op: the person reviewed or edited an action on the phone. One that is gone or malformed is passed over. */
function setAction(d: IcloudDeps, body: Record<string, unknown>) {
  const id = typeof body.actionId === 'string' ? body.actionId : ''
  const a = d.actions?.get(id)
  if (!d.actions || !a || a.meetingId !== body.meetingId) return
  const s = (k: string) => (typeof body[k] === 'string' ? (body[k] as string) : undefined)
  try {
    const edits = { title: s('title'), detail: s('detail'), priority: s('priority') as Action['priority'] | undefined, repo: body.repo === null ? null : s('repo') }
    if (Object.values(edits).some((v) => v !== undefined)) d.actions.edit(id, edits)
    const status = s('status')
    if (status && PHONE_STATUSES.has(status)) d.actions.setStatus(id, status as ActionStatus, 'person')
  } catch (e) {
    d.log('MARGIN icloud', 'action op skipped', id, (e as Error).message)
  }
}

/** The phone's copy of a meeting's actions, one file per meeting (desktop/margin/actions) */
export const actionsPath = (root: string, meetingId: string) => join(root, 'desktop', 'margin', 'actions', `${encodeURIComponent(meetingId)}.json`)

export async function publishActions(d: Pick<IcloudDeps, 'actions' | 'root'>, meetingIds: Iterable<string>): Promise<number> {
  if (!d.actions) return 0
  let n = 0
  for (const meetingId of meetingIds) {
    await writeJson(actionsPath(d.root, meetingId), { meetingId, actions: d.actions.forMeeting(meetingId) })
    n++
  }
  return n
}

/**
 * Runs a pass every `everyMs` (and on kick) while the container folder exists; passes never overlap. Off on any
 * platform without iCloud Drive: the folder is never there.
 */
export function startIcloudSync(d: IcloudDeps, everyMs = 10_000) {
  let running: Promise<void> | null = null, again = false
  const importing = new Set<string>()
  // actions changed since they were last written for the phone; every meeting's on the first pass
  const dirtyActions = new Set<string>(d.actions?.meetingsWithActions() ?? [])
  d.actions?.onChange((id) => { dirtyActions.add(id); void kick() })
  const pass = async () => {
    if (!existsSync(d.root)) return
    try {
      await ingest(d, importing)
      await publish(d)
      const ids = [...dirtyActions]
      dirtyActions.clear()
      try { await publishActions(d, ids) } catch (e) { ids.forEach((id) => dirtyActions.add(id)); throw e }
    } catch (err) {
      d.log('MARGIN icloud', 'pass failed', (err as Error)?.name ?? 'error')
    }
  }
  const kick = () => {
    if (running) { again = true; return running }
    running = (async () => { do { again = false; await pass() } while (again) })().finally(() => { running = null })
    return running
  }
  const timer = setInterval(() => { void kick() }, everyMs)
  timer.unref?.()
  void kick()
  return { kick, stop: () => clearInterval(timer) }
}
