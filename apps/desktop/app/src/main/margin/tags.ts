// Margin: tags on notes (#client-acme, #site, #follow-up), in Margin's own table. Shown on the note, in the sidebar,
// on a page per tag, and to AI apps over MCP.
import type { Store } from '../store'

export const TAGS_PER_NOTE = 12
const TAG_MAX = 32

/** "#Client Acme" → "client-acme": lowercase, letters, digits and dashes; null when nothing is left */
export function normalizeTag(raw: string): string | null {
  const s = raw.normalize('NFKC').trim().replace(/^#+/, '').toLowerCase()
    .replace(/[\s_/]+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, TAG_MAX)
  return s || null
}

export function createTags(store: Pick<Store, 'db'>, now: () => number = Date.now) {
  store.db.exec(`CREATE TABLE IF NOT EXISTS margin_tags (
    meeting_id TEXT NOT NULL, tag TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (meeting_id, tag));
    CREATE INDEX IF NOT EXISTS margin_tags_tag ON margin_tags(tag);`)
  const listeners = new Set<(meetingId: string) => void>()
  return {
    onChange(fn: (meetingId: string) => void) { listeners.add(fn); return () => listeners.delete(fn) },
    forMeeting(meetingId: string): string[] {
      return store.db.prepare('SELECT tag FROM margin_tags WHERE meeting_id = ? ORDER BY added_at, tag').all(meetingId).map((r) => String(r.tag))
    },
    /** replaces the note's tags (tidied, no repeats, at most TAGS_PER_NOTE); gives what was kept */
    set(meetingId: string, raw: string[]): string[] {
      const before = new Map(store.db.prepare('SELECT tag, added_at FROM margin_tags WHERE meeting_id = ?').all(meetingId).map((r) => [String(r.tag), Number(r.added_at)]))
      const tags = [...new Set(raw.map(normalizeTag).filter((t): t is string => !!t))].slice(0, TAGS_PER_NOTE)
      store.db.exec('BEGIN')
      try {
        store.db.prepare('DELETE FROM margin_tags WHERE meeting_id = ?').run(meetingId)
        const add = store.db.prepare('INSERT INTO margin_tags (meeting_id, tag, added_at) VALUES (?, ?, ?)')
        tags.forEach((t, i) => add.run(meetingId, t, before.get(t) ?? now() + i))
        store.db.exec('COMMIT')
      } catch (e) { store.db.exec('ROLLBACK'); throw e }
      for (const l of listeners) l(meetingId)
      return this.forMeeting(meetingId)
    },
    /** every tag in use on a note that isn't in the Trash, most used first */
    all(): Array<{ tag: string; count: number }> {
      return store.db.prepare(`SELECT t.tag, COUNT(*) AS n FROM margin_tags t JOIN meetings m ON m.id = t.meeting_id
        WHERE m.trashed_at IS NULL GROUP BY t.tag ORDER BY n DESC, t.tag`).all().map((r) => ({ tag: String(r.tag), count: Number(r.n) }))
    },
    /** the notes with a tag, newest first */
    meetings(tag: string): Array<{ id: string; title: string; startedAt: number }> {
      const t = normalizeTag(tag)
      if (!t) return []
      return store.db.prepare(`SELECT m.id, m.title, m.started_at FROM margin_tags t JOIN meetings m ON m.id = t.meeting_id
        WHERE t.tag = ? AND m.trashed_at IS NULL ORDER BY m.started_at DESC`).all(t)
        .map((r) => ({ id: String(r.id), title: String(r.title), startedAt: Number(r.started_at) }))
    },
  }
}
export type Tags = ReturnType<typeof createTags>
