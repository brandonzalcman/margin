// Margin: a meeting's note type (from the iPhone): its id, name and standing instruction, in Margin's own table. The
// notes module reads the instruction each time it writes (hookNotes' template), so "Write again" keeps the type.
import type { Store } from '../store'
import { TEMPLATE_MAX } from '../notes/enhance'

export type NoteTemplate = { id: string; name: string; instruction: string }

const ID = /^[\w-]{1,64}$/

/** A template as a phone sends it, checked; undefined for anything else (it is optional everywhere) */
export function templateOf(v: unknown): NoteTemplate | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const t = v as Record<string, unknown>
  if (typeof t.id !== 'string' || !ID.test(t.id) || typeof t.instruction !== 'string') return undefined
  const name = typeof t.name === 'string' ? t.name.slice(0, 80) : t.id
  return { id: t.id, name, instruction: t.instruction.slice(0, TEMPLATE_MAX) }
}

export function createTemplates(store: Pick<Store, 'db'>) {
  store.db.exec(`CREATE TABLE IF NOT EXISTS margin_meeting_templates (
    meeting_id TEXT PRIMARY KEY, template_id TEXT NOT NULL, name TEXT NOT NULL, instruction TEXT NOT NULL)`)
  const get = store.db.prepare('SELECT template_id, name, instruction FROM margin_meeting_templates WHERE meeting_id = ?')
  return {
    get(meetingId: string): NoteTemplate | undefined {
      const r = get.get(meetingId)
      return r ? { id: String(r.template_id), name: String(r.name), instruction: String(r.instruction) } : undefined
    },
    /** what hookNotes adds to the prompt: nothing for a plain meeting */
    instruction(meetingId: string): string | undefined {
      return this.get(meetingId)?.instruction.trim() || undefined
    },
    /** true when it changed (so the notes are worth writing again) */
    set(meetingId: string, t: NoteTemplate | undefined): boolean {
      const before = this.get(meetingId)
      if (!t || !t.instruction.trim()) {
        store.db.prepare('DELETE FROM margin_meeting_templates WHERE meeting_id = ?').run(meetingId)
        return !!before
      }
      store.db.prepare('INSERT OR REPLACE INTO margin_meeting_templates (meeting_id, template_id, name, instruction) VALUES (?, ?, ?, ?)')
        .run(meetingId, t.id, t.name, t.instruction)
      return before?.instruction !== t.instruction
    },
  }
}
export type Templates = ReturnType<typeof createTemplates>
