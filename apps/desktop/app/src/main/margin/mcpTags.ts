// Margin's MCP tools for tags, and a way to give Yogurt's server more than one set of Margin tools.
import { Refusal, list, str } from '../mcp/args'
import type { McpExtra, Tool } from '../mcp/server'
import { idArg } from '../mcp/server'
import type { Tags } from './tags'

const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }

export const tagTools: Tool[] = [
  { name: 'list_tags', annotations: readOnly,
    description: "The person's tags (like client-acme or site-walk) with how many notes have each. With tag, the notes that have it (id, title, start).",
    inputSchema: { type: 'object', properties: { tag: { type: 'string', description: 'A tag, to list its notes' } } } },
  { name: 'set_tags', annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    description: "Sets a meeting's tags, replacing them: lowercase words with dashes (\"#Client Acme\" becomes client-acme), at most 12. Gives the tags kept.",
    inputSchema: { type: 'object', properties: { id: idArg, tags: { type: 'array', items: { type: 'string' } } }, required: ['id', 'tags'] } },
]

export function tagsMcp(tags: Tags): McpExtra {
  return {
    tools: tagTools,
    changes: ['set_tags'],
    instructions: 'Notes can carry tags (list_tags).',
    handlers: ({ meetingOf }) => ({
      async list_tags(a) {
        const tag = str(a, 'tag', { max: 64 })
        if (tag) return JSON.stringify(tags.meetings(tag).map((m) => ({ id: m.id, title: m.title, start: new Date(m.startedAt).toISOString() })), null, 2)
        const all = tags.all()
        return all.length ? JSON.stringify(all, null, 2) : 'No tags yet.'
      },
      async set_tags(a) {
        const m = meetingOf(a.id)
        const raw = list(a, 'tags', { max: 50, required: true })!
        if (raw.some((x) => typeof x !== 'string')) throw new Refusal('tags is a list of words.')
        return JSON.stringify({ id: m.id, tags: tags.set(m.id, raw as string[]) })
      },
    }),
  }
}

/** several Margin tool sets as Yogurt's one `extra` */
export function mergeExtras(...extras: McpExtra[]): McpExtra {
  return {
    tools: extras.flatMap((e) => e.tools),
    changes: extras.flatMap((e) => e.changes),
    instructions: extras.map((e) => e.instructions).filter(Boolean).join(' '),
    handlers: (ctx) => Object.assign({}, ...extras.map((e) => e.handlers(ctx))),
  }
}
