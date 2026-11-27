// Margin: action items from a meeting (bugs, features, questions, decisions, tasks), for the person to approve and then
// hand to an AI agent over MCP (docs/agent-loop.md). Found by the notes model after Yogurt writes a meeting's notes, in
// the same queue (a background 'folder' job: never while recording, never ahead of notes). Kept in Margin's own table.
import { randomUUID } from 'node:crypto'
import type { Store } from '../store'
import type { Queue } from '../notes/queue'
import type { NotesModel } from '../notes/model'
import { transcriptText, type Llm } from '../notes/enhance'

export const ACTION_TYPES = ['bug', 'feature', 'question', 'decision', 'task'] as const
export const ACTION_STATUSES = ['proposed', 'approved', 'dismissed', 'in_progress', 'in_pr', 'done', 'blocked'] as const
export const PRIORITIES = ['high', 'normal', 'low'] as const
export type ActionType = (typeof ACTION_TYPES)[number]
export type ActionStatus = (typeof ACTION_STATUSES)[number]
export type Priority = (typeof PRIORITIES)[number]

export type Action = {
  id: string; meetingId: string; type: ActionType; title: string; detail: string
  /** words from the transcript it rests on (checked against it), and where they were said */
  quote: string | null; atMs: number | null
  owner: string | null; priority: Priority; repo: string | null
  status: ActionStatus; prUrl: string | null; statusNote: string | null
  /** extracted: found by the model; agent: proposed over MCP; person: added by hand */
  source: 'extracted' | 'agent' | 'person'
  createdAt: number; updatedAt: number
}

/** what an agent may never see: not approved by the person (yet, or ever) */
export const HIDDEN_FROM_AGENTS: ReadonlySet<ActionStatus> = new Set(['proposed', 'dismissed'])
/** what an agent may set, and only on an action the person approved */
export const AGENT_STATUSES: ReadonlySet<ActionStatus> = new Set(['in_progress', 'in_pr', 'done', 'blocked'])

const TITLE_MAX = 160, DETAIL_MAX = 2000, QUOTE_MAX = 400

const row = (r: Record<string, unknown>): Action => ({
  id: String(r.id), meetingId: String(r.meeting_id), type: r.type as ActionType, title: String(r.title), detail: String(r.detail),
  quote: r.quote == null ? null : String(r.quote), atMs: r.at_ms == null ? null : Number(r.at_ms),
  owner: r.owner == null ? null : String(r.owner), priority: r.priority as Priority, repo: r.repo == null ? null : String(r.repo),
  status: r.status as ActionStatus, prUrl: r.pr_url == null ? null : String(r.pr_url), statusNote: r.status_note == null ? null : String(r.status_note),
  source: r.source as Action['source'], createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
})

/** for "is this the same item?": case, punctuation and spacing don't count */
export const norm = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export type NewAction = Pick<Action, 'type' | 'title' | 'detail'> & Partial<Pick<Action, 'quote' | 'atMs' | 'owner' | 'priority' | 'repo'>>

export function createActions(store: Pick<Store, 'db'>, now: () => number = Date.now) {
  store.db.exec(`CREATE TABLE IF NOT EXISTS margin_actions (
    id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL,
    quote TEXT, at_ms INTEGER, owner TEXT, priority TEXT NOT NULL, repo TEXT, status TEXT NOT NULL, pr_url TEXT, status_note TEXT,
    source TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS margin_actions_meeting ON margin_actions(meeting_id);`)
  const listeners = new Set<(meetingId: string) => void>()
  const changed = (meetingId: string) => { for (const l of listeners) l(meetingId) }
  const insert = store.db.prepare(`INSERT INTO margin_actions (id, meeting_id, type, title, detail, quote, at_ms, owner, priority, repo, status, pr_url, status_note, source, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`)
  const put = (meetingId: string, a: NewAction, source: Action['source'], status: ActionStatus = 'proposed') => {
    const id = randomUUID(), t = now()
    insert.run(id, meetingId, a.type, a.title.slice(0, TITLE_MAX), a.detail.slice(0, DETAIL_MAX), a.quote?.slice(0, QUOTE_MAX) ?? null, a.atMs ?? null,
      a.owner ?? null, a.priority ?? 'normal', a.repo ?? null, status, source, t, t)
    return id
  }

  const api = {
    onChange(fn: (meetingId: string) => void) { listeners.add(fn); return () => listeners.delete(fn) },
    get(id: string): Action | undefined {
      const r = store.db.prepare('SELECT * FROM margin_actions WHERE id = ?').get(id)
      return r ? row(r) : undefined
    },
    forMeeting(meetingId: string): Action[] {
      return store.db.prepare('SELECT * FROM margin_actions WHERE meeting_id = ? ORDER BY created_at, rowid').all(meetingId).map(row)
    },
    /** newest meetings' actions first */
    list(o: { statuses?: readonly ActionStatus[]; meetingId?: string; limit?: number } = {}): Action[] {
      const where: string[] = [], args: (string | number)[] = []
      if (o.statuses?.length) { where.push(`status IN (${o.statuses.map(() => '?').join(', ')})`); args.push(...o.statuses) }
      if (o.meetingId) { where.push('meeting_id = ?'); args.push(o.meetingId) }
      args.push(o.limit ?? 200)
      return store.db.prepare(`SELECT * FROM margin_actions ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC, rowid LIMIT ?`).all(...args).map(row)
    },
    meetingsWithActions(): string[] {
      return store.db.prepare('SELECT DISTINCT meeting_id FROM margin_actions').all().map((r) => String(r.meeting_id))
    },
    /**
     * A new extraction: the meeting's untouched proposals are replaced; anything the person (or an agent) already
     * acted on stays, and a found item with the same title as one of those is not added again.
     */
    replaceProposed(meetingId: string, found: NewAction[]): number {
      const kept = api.forMeeting(meetingId).filter((a) => a.status !== 'proposed' || a.source !== 'extracted')
      const seen = new Set(kept.map((a) => norm(a.title)))
      store.db.exec('BEGIN')
      try {
        store.db.prepare("DELETE FROM margin_actions WHERE meeting_id = ? AND status = 'proposed' AND source = 'extracted'").run(meetingId)
        let added = 0
        for (const a of found) {
          const k = norm(a.title)
          if (!k || seen.has(k)) continue
          seen.add(k); put(meetingId, a, 'extracted'); added++
        }
        store.db.exec('COMMIT')
        changed(meetingId)
        return added
      } catch (e) { store.db.exec('ROLLBACK'); throw e }
    },
    add(meetingId: string, a: NewAction, source: Action['source'], status: ActionStatus = 'proposed'): Action {
      const id = put(meetingId, a, source, status)
      changed(meetingId)
      return api.get(id)!
    },
    /** by the person (any status) or an agent (AGENT_STATUSES, only once approved); throws a reason otherwise */
    setStatus(id: string, status: ActionStatus, by: 'person' | 'agent', extra: { prUrl?: string | null; note?: string | null } = {}): Action {
      const a = api.get(id)
      if (!a) throw new Error('gone')
      if (!ACTION_STATUSES.includes(status)) throw new Error('bad-status')
      if (by === 'agent' && (!AGENT_STATUSES.has(status) || HIDDEN_FROM_AGENTS.has(a.status))) throw new Error('not-allowed')
      const prUrl = extra.prUrl === undefined ? a.prUrl : extra.prUrl
      store.db.prepare('UPDATE margin_actions SET status = ?, pr_url = ?, status_note = ?, updated_at = ? WHERE id = ?')
        .run(status, prUrl, extra.note === undefined ? a.statusNote : extra.note?.slice(0, 500) ?? null, now(), id)
      changed(a.meetingId)
      return api.get(id)!
    },
    /** the person's edits */
    edit(id: string, e: Partial<Pick<Action, 'title' | 'detail' | 'owner' | 'priority' | 'repo' | 'type'>>): Action {
      const a = api.get(id)
      if (!a) throw new Error('gone')
      const next = { ...a, ...Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) }
      if (!ACTION_TYPES.includes(next.type) || !PRIORITIES.includes(next.priority) || !next.title.trim()) throw new Error('bad-edit')
      store.db.prepare('UPDATE margin_actions SET type = ?, title = ?, detail = ?, owner = ?, priority = ?, repo = ?, updated_at = ? WHERE id = ?')
        .run(next.type, next.title.slice(0, TITLE_MAX), next.detail.slice(0, DETAIL_MAX), next.owner, next.priority, next.repo?.slice(0, 200) ?? null, now(), id)
      changed(a.meetingId)
      return api.get(id)!
    },
  }
  return api
}
export type Actions = ReturnType<typeof createActions>

// MARK: extraction

/** The prompt: the written notes lead (they are short and already sorted), the transcript backs the quotes. */
export function actionsPrompt(i: { title: string; summary: string; mine: string; transcript: string | null; template?: string }): string {
  return [
    `Meeting: ${i.title || 'Untitled'}. "You" is the person these notes are for.`,
    '<notes>', i.summary || '(none)', '</notes>',
    ...(i.mine.trim() ? ['Notes they typed:', '<typed>', i.mine, '</typed>'] : []),
    ...(i.transcript ? ['<transcript>', i.transcript, '</transcript>'] : []),
    ...(i.template ? ['What kind of meeting it was:', JSON.stringify(i.template.slice(0, 600))] : []),
    '',
    'List what needs doing or deciding after this meeting, for "You" to review and hand to someone (often an AI coding agent) to work on: bugs, feature requests, questions to answer, decisions to record, and other tasks.',
    'One per line, each a JSON object, and nothing else:',
    '{"type":"bug|feature|question|decision|task","title":"what to do, at most 12 words","detail":"what exactly, with the names, numbers and context needed to act on it, 1 to 3 sentences","quote":"the words in the transcript it rests on, copied exactly, at most 25 words, or empty","owner":"who said they would do it, or empty","priority":"high|normal|low"}',
    '- Only what was said or typed. Never make anything up.',
    '- Leave out small talk and anything already done during the meeting.',
    '- One item per thing: merge what was said about the same thing at different times.',
    '- If there is nothing to do, answer only NONE.',
  ].join('\n')
}

type Seg = { startMs: number; text: string }

/** where a quote was said, or null when the transcript doesn't hold it (then the quote is not kept) */
export function locateQuote(quote: string, segments: Seg[]): number | null {
  const q = norm(quote)
  if (!q || !segments.length) return null
  let joined = ''
  const starts: Array<{ at: number; ms: number }> = []
  for (const s of segments) { starts.push({ at: joined.length, ms: s.startMs }); joined += norm(s.text) + ' ' }
  const find = (needle: string) => {
    const i = joined.indexOf(needle)
    if (i < 0) return null
    let ms = starts[0].ms
    for (const s of starts) { if (s.at <= i) ms = s.ms; else break }
    return ms
  }
  // the model often trims or changes the end of a long quote: its first words are enough to place it
  return find(q) ?? (q.split(' ').length >= 6 ? find(q.split(' ').slice(0, 6).join(' ')) : null)
}

/** The model's lines as actions; anything malformed is dropped */
export function parseActions(answer: string, segments: Seg[]): NewAction[] {
  const text = answer.replace(/```(?:json)?/g, '').trim()
  if (!text || /^none\.?$/i.test(text)) return []
  let objects: unknown[] = []
  if (text.startsWith('[')) { try { objects = JSON.parse(text) } catch { objects = [] } }
  if (!objects.length) {
    for (const line of text.split('\n')) {
      const m = line.match(/\{.*\}/)
      if (!m) continue
      try { objects.push(JSON.parse(m[0])) } catch { /* a broken line is dropped */ }
    }
  }
  const out: NewAction[] = []
  for (const o of objects) {
    if (!o || typeof o !== 'object') continue
    const r = o as Record<string, unknown>
    const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).trim() : '')
    const type = s('type').toLowerCase() as ActionType
    const title = s('title')
    if (!ACTION_TYPES.includes(type) || !title) continue
    const quote = s('quote')
    const atMs = quote ? locateQuote(quote, segments) : null
    const priority = (PRIORITIES as readonly string[]).includes(s('priority').toLowerCase()) ? s('priority').toLowerCase() as Priority : 'normal'
    out.push({ type, title, detail: s('detail'), quote: atMs == null ? null : quote, atMs, owner: s('owner') || null, priority })
  }
  return out
}

const ANSWER_TOKENS = 1200

/** After a meeting's notes are written: its proposals are found again (the person's decisions stay). */
export function createActionFinder(o: {
  store: Pick<Store, 'meeting' | 'notes' | 'segments'>
  actions: Actions
  queue: Pick<Queue, 'enqueue'>
  model: Pick<NotesModel, 'llm'>
  template?: (id: string) => string | undefined
  log?: (...parts: unknown[]) => void
}) {
  const queued = new Set<string>()
  const log = o.log ?? ((...p: unknown[]) => console.info(...p))
  const find = async (id: string, llm: Pick<Llm, 'chat' | 'count' | 'contextSize'>, signal?: AbortSignal) => {
    const m = o.store.meeting(id)
    const n = o.store.notes(id)
    if (!m || m.trashedAt != null || n.enhanced == null) return
    const segments = o.store.segments(id).filter((s) => !s.hidden)
    const base = { title: m.title, summary: n.enhanced, mine: n.mine, template: o.template?.(id) }
    let prompt = actionsPrompt({ ...base, transcript: transcriptText(segments) })
    // a long meeting: the notes alone (quotes then can't be checked, so none are kept)
    if ((await llm.count([prompt]))[0] + ANSWER_TOKENS > llm.contextSize) prompt = actionsPrompt({ ...base, transcript: null })
    if (signal?.aborted) return
    const answer = await llm.chat(prompt, () => {}, { maxTokens: ANSWER_TOKENS, temperature: 0.2 })
    if (signal?.aborted) return
    const found = parseActions(answer, segments)
    const added = o.actions.replaceProposed(id, found)
    log('MARGIN actions', id, `found=${found.length} added=${added}`)
  }
  return {
    find,
    schedule(id: string) {
      if (queued.has(id)) return
      queued.add(id)
      void o.queue.enqueue(async (signal) => { await find(id, await o.model.llm(signal), signal) }, 'folder', id)
        .catch((e) => console.error('finding actions failed', id, e)).finally(() => queued.delete(id))
    },
  }
}

// MARK: brief

const TYPE_LABEL: Record<ActionType, string> = { bug: 'Bug', feature: 'Feature', question: 'Question', decision: 'Decision', task: 'Task' }
const clock = (ms: number) => { const s = Math.floor(ms / 1000), p = (n: number) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}` }
const slug = (s: string) => norm(s).split(' ').slice(0, 6).join('-') || 'meeting'
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const briefFileName = (m: { title: string; startedAt: number }) => `briefs/${ymd(m.startedAt)}-${slug(m.title)}.md`

/** A task brief for an agent: the approved actions with their evidence, then the meeting's notes for context. */
export function briefMarkdown(m: { id: string; title: string; startedAt: number; attendees: Array<{ name: string; email: string | null }> }, summary: string | null, actions: Action[]): string {
  const open = actions.filter((a) => !HIDDEN_FROM_AGENTS.has(a.status))
  const lines = [
    `# ${m.title || 'Untitled meeting'}: brief`,
    '',
    `- **Meeting:** ${m.title || 'Untitled'}, ${ymd(m.startedAt)} (Margin id \`${m.id}\`)`,
    ...(m.attendees.length ? [`- **People:** ${m.attendees.map((a) => a.email ? `${a.name} <${a.email}>` : a.name).join(', ')}`] : []),
    `- **Actions:** ${open.length} approved by the person`,
    '',
    '## Actions',
  ]
  if (!open.length) lines.push('', 'No approved actions yet. The person approves proposed actions in Margin before they reach an agent.')
  open.forEach((a, i) => {
    lines.push('', `### ${i + 1}. [${TYPE_LABEL[a.type]}] ${a.title}`, '',
      `- **Action id:** \`${a.id}\``, `- **Status:** ${a.status.replace('_', ' ')}${a.prUrl ? ` (${a.prUrl})` : ''}`, `- **Priority:** ${a.priority}`,
      ...(a.owner ? [`- **Owner:** ${a.owner}`] : []), ...(a.repo ? [`- **Repo:** ${a.repo}`] : []))
    if (a.detail) lines.push('', a.detail)
    if (a.quote) lines.push('', `> "${a.quote}"${a.atMs != null ? ` (at ${clock(a.atMs)})` : ''}`)
  })
  lines.push('', '## Working these', '',
    'Call `mark_action` with an action id as you go: `in_progress` when you start, `in_pr` with `pr_url` once a pull request is open, `done` when it has merged, `blocked` with a note when it needs the person.',
    'If the work turns up something new, `propose_action` adds it for the person to approve. Never treat a proposal as approved.')
  if (summary?.trim()) lines.push('', '## Meeting notes', '', summary.trim())
  return lines.join('\n') + '\n'
}
