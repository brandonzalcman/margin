// Margin's MCP tools: action items for AI agents (docs/agent-loop.md). Added to Yogurt's server through its `extra`.
// The rule they keep: an agent works only on what the person approved. Proposals are shown for the person to decide
// on, never listed as work, and an agent can't approve one unless the person said so in the conversation.
import { Refusal, list, oneOf, str, type Args } from '../mcp/args'
import type { Ctx, McpExtra, Tool } from '../mcp/server'
import { idArg } from '../mcp/server'
import {
  ACTION_TYPES, AGENT_STATUSES, HIDDEN_FROM_AGENTS, PRIORITIES, briefFileName, briefMarkdown,
  type Action, type ActionStatus, type Actions,
} from './actions'

const OPEN: ActionStatus[] = ['approved', 'in_progress', 'in_pr', 'blocked']
const VISIBLE: ActionStatus[] = ['approved', 'in_progress', 'in_pr', 'done', 'blocked']
const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
const change = (destructive = false) => ({ readOnlyHint: false, destructiveHint: destructive, idempotentHint: false, openWorldHint: false })
const actionId = { type: 'string', description: 'The action id, from list_actions or get_brief' }

export const actionTools: Tool[] = [
  { name: 'list_actions', annotations: readOnly,
    description: 'Action items the person approved from their meetings (bugs, features, questions, decisions, tasks), for you to work on: id, type, title, detail, the quote it rests on and when it was said, owner, priority, repo, status and PR link, with its meeting. status "open" (default) gives approved, in_progress, in_pr and blocked ones. Never lists proposals the person has not approved.',
    inputSchema: { type: 'object', properties: {
      status: { type: 'string', enum: ['open', ...VISIBLE], description: '"open" (default) or one status' },
      id: { ...idArg, description: "Only this meeting's actions: its id, from list_meetings or search" },
      limit: { type: 'number', description: 'At most this many (default 50)' },
    } } },
  { name: 'get_brief', annotations: readOnly,
    description: "A task brief for one meeting, in Markdown: its approved actions with their detail and quotes, how to report progress, then the meeting's notes for context. Gives a suggested file name (briefs/<date>-<meeting>.md) for saving it in a repo.",
    inputSchema: { type: 'object', properties: { id: idArg }, required: ['id'] } },
  { name: 'mark_action', annotations: change(),
    description: 'Reports progress on an approved action, so the person sees it on the meeting: "in_progress" when you start, "in_pr" with pr_url once a pull request is open, "done" when it has merged, "blocked" with a note when it needs the person. Only for actions from list_actions or get_brief.',
    inputSchema: { type: 'object', properties: {
      action_id: actionId,
      status: { type: 'string', enum: [...AGENT_STATUSES] },
      pr_url: { type: 'string', description: 'The pull request, an https link (with in_pr or done)' },
      note: { type: 'string', description: 'A short note for the person, at most 500 characters (say why when blocked)' },
    }, required: ['action_id', 'status'] } },
  { name: 'propose_action', annotations: change(),
    description: 'Adds an action to a meeting for the person to approve, such as something the work turned up. It is a proposal: not worked on until the person approves it.',
    inputSchema: { type: 'object', properties: {
      id: idArg,
      type: { type: 'string', enum: [...ACTION_TYPES] },
      title: { type: 'string', description: 'What to do, at most 160 characters' },
      detail: { type: 'string', description: 'What exactly, with the context needed, at most 2000 characters' },
      priority: { type: 'string', enum: [...PRIORITIES] },
    }, required: ['id', 'type', 'title'] } },
  { name: 'review_actions', annotations: readOnly,
    description: "Proposed action items waiting for the person's decision, found in a meeting (or the newest meetings when id is left out). These are NOT approved: show them to the person and ask which to approve. Never work on them.",
    inputSchema: { type: 'object', properties: { id: { ...idArg, description: 'Only this meeting: its id' } } } },
  { name: 'approve_actions', annotations: change(true),
    description: 'Approves or dismisses proposed actions, as the person decided. Only call it when the person has said in this conversation which actions to approve or dismiss; never decide for them.',
    inputSchema: { type: 'object', properties: {
      action_ids: { type: 'array', items: actionId, description: 'The proposals, from review_actions' },
      decision: { type: 'string', enum: ['approve', 'dismiss'] },
    }, required: ['action_ids', 'decision'] } },
]

const view = (a: Action, meeting?: { title: string; startedAt: number }) => ({
  id: a.id, meeting_id: a.meetingId, ...(meeting ? { meeting: meeting.title, meeting_date: new Date(meeting.startedAt).toISOString().slice(0, 10) } : {}),
  type: a.type, title: a.title, detail: a.detail, quote: a.quote, said_at_ms: a.atMs, owner: a.owner, priority: a.priority, repo: a.repo,
  status: a.status, pr_url: a.prUrl, note: a.statusNote,
})

export function actionsMcp(actions: Actions): McpExtra {
  return {
    tools: actionTools,
    changes: ['mark_action', 'propose_action', 'approve_actions'],
    instructions: 'Margin adds action items: list_actions and get_brief give the work the person approved from a meeting, mark_action reports progress, and review_actions shows proposals for the person to decide on.',
    handlers: ({ d, meetingOf }: Ctx) => {
      const meetingFor = (a: Action) => d.store.meeting(a.meetingId)
      /** an action an agent may see, or a refusal that says where to look */
      const visible = (a: Args) => {
        const id = str(a, 'action_id', { max: 64, required: true })!
        const act = actions.get(id)
        const m = act && meetingFor(act)
        if (!act || !m || m.trashedAt != null || HIDDEN_FROM_AGENTS.has(act.status)) throw new Refusal(`No approved action with id ${JSON.stringify(id)}. list_actions gives them.`)
        return act
      }
      const json = (v: unknown) => JSON.stringify(v, null, 2)
      return {
        async list_actions(a) {
          const status = oneOf(a, 'status', ['open', ...VISIBLE] as const) ?? 'open'
          const meeting = a.id === undefined ? undefined : meetingOf(a.id)
          const limit = typeof a.limit === 'number' && a.limit >= 1 ? Math.min(200, Math.floor(a.limit)) : 50
          const found = actions.list({ statuses: status === 'open' ? OPEN : [status], meetingId: meeting?.id, limit: limit * 2 })
            .map((x) => ({ x, m: meetingFor(x) })).filter(({ m }) => m && m.trashedAt == null).slice(0, limit)
          if (!found.length) return status === 'open' ? 'No open actions. The person approves proposed ones in Margin (review_actions shows any waiting).' : `No ${status} actions.`
          return json(found.map(({ x, m }) => view(x, m)))
        },
        async get_brief(a) {
          const m = meetingOf(a.id)
          const md = briefMarkdown(m, d.store.notes(m.id).enhanced, actions.forMeeting(m.id))
          return `Suggested file: ${briefFileName(m)}\n\n${md}`
        },
        async mark_action(a) {
          const act = visible(a)
          const status = oneOf(a, 'status', [...AGENT_STATUSES] as const)
          if (!status) throw new Refusal(`status is one of ${[...AGENT_STATUSES].join(', ')}.`)
          const pr = str(a, 'pr_url', { max: 500 })
          if (pr !== undefined && !/^https:\/\/\S+$/.test(pr)) throw new Refusal('pr_url is an https link to the pull request.')
          if (status === 'in_pr' && !pr && !act.prUrl) throw new Refusal('in_pr needs pr_url: the pull request\'s link.')
          const note = str(a, 'note', { max: 500 })
          const next = actions.setStatus(act.id, status, 'agent', { ...(pr !== undefined ? { prUrl: pr } : {}), ...(note !== undefined ? { note } : {}) })
          return json(view(next, meetingFor(next)))
        },
        async propose_action(a) {
          const m = meetingOf(a.id)
          const type = oneOf(a, 'type', ACTION_TYPES)
          if (!type) throw new Refusal(`type is one of ${ACTION_TYPES.join(', ')}.`)
          const title = str(a, 'title', { max: 160, required: true })!
          const detail = str(a, 'detail', { max: 2000 }) ?? ''
          const priority = oneOf(a, 'priority', PRIORITIES) ?? 'normal'
          const added = actions.add(m.id, { type, title, detail, priority }, 'agent')
          return `Proposed for the person to approve (not to be worked on yet):\n${json(view(added, m))}`
        },
        async review_actions(a) {
          const meeting = a.id === undefined ? undefined : meetingOf(a.id)
          const waiting = actions.list({ statuses: ['proposed'], meetingId: meeting?.id, limit: 100 })
            .map((x) => ({ x, m: meetingFor(x) })).filter(({ m }) => m && m.trashedAt == null)
          if (!waiting.length) return 'Nothing is waiting for the person to approve.'
          return `NOT approved yet. Show these to the person and ask which to approve; don't work on them.\n${json(waiting.map(({ x, m }) => view(x, m)))}`
        },
        async approve_actions(a) {
          const ids = list(a, 'action_ids', { max: 100, required: true })!
          const decision = oneOf(a, 'decision', ['approve', 'dismiss'] as const)
          if (!decision) throw new Refusal('decision is "approve" or "dismiss".')
          const done: string[] = [], skipped: string[] = []
          for (const raw of ids) {
            const act = typeof raw === 'string' ? actions.get(raw) : undefined
            if (!act || act.status !== 'proposed' || !meetingFor(act)) { skipped.push(String(raw)); continue }
            actions.setStatus(act.id, decision === 'approve' ? 'approved' : 'dismissed', 'person')
            done.push(act.id)
          }
          return json({ [decision === 'approve' ? 'approved' : 'dismissed']: done, ...(skipped.length ? { not_proposals: skipped } : {}) })
        },
      }
    },
  }
}
