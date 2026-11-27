// Margin: a calendar from an .ics file (an exported calendar, a set of invites), next to Yogurt's calendar links.
// The file is copied into the profile (calendars/) and connected like a link whose address is that copy, so Yogurt's
// parser, cache, agenda and calendar list take it as they are. It's a snapshot: importing the file again updates it.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { basename, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MAX_BYTES } from '../calendarLink/get'
import { icsFeed } from '../calendarLink/ics'
import { loadSettings, updateSettings } from '../settings'

export const IMPORTED_SOURCE = 'Imported file'
export type ImportResult = { ok: true; id: string; name: string } | { ok: false; error: 'not-calendar' | 'too-big' | 'unreadable' }

/** Yogurt's calendar fetch, plus file:// addresses inside the imported-calendars folder (and nowhere else) */
export function localCalendarGet(get: (url: string) => Promise<string>, dir: string) {
  const root = resolve(dir) + sep
  return async (url: string): Promise<string> => {
    if (!url.startsWith('file:')) return get(url)
    const path = resolve(fileURLToPath(url))
    if (!path.startsWith(root)) throw new Error('not an imported calendar')
    if ((await stat(path)).size > MAX_BYTES) throw new Error('too big')
    return readFile(path, 'utf8')
  }
}

type Stored = { id: string; name: string; host: string; url: string }

export async function importIcsFile(path: string, d: {
  /** settings.json, where Yogurt keeps its calendar links */
  file: string
  /** the profile's calendars/ folder */
  dir: string
  seal: (plain: string) => string
  open: (sealed: string) => string
}): Promise<ImportResult> {
  let text: string
  try {
    if ((await stat(path)).size > MAX_BYTES) return { ok: false, error: 'too-big' }
    text = await readFile(path, 'utf8')
  } catch { return { ok: false, error: 'unreadable' } }
  const id = randomUUID()
  const ref = { id, name: '' }
  let name: string | null | undefined
  try {
    const feed = icsFeed(text, ref)
    name = feed.name
  } catch { return { ok: false, error: 'not-calendar' } }
  const label = (name?.trim() || basename(path, extname(path))).slice(0, 120)

  await mkdir(d.dir, { recursive: true })
  const copy = join(d.dir, `${id}.ics`)
  await copyFile(path, copy)
  const links: Stored[] = loadSettings(d.file).calendarLinks ?? []
  // importing the same file again replaces the earlier copy rather than adding a second calendar
  const again = links.filter((l) => l.host === IMPORTED_SOURCE && l.name === label)
  updateSettings(d.file, { calendarLinks: [...links.filter((l) => !again.includes(l)), { id, name: label, host: IMPORTED_SOURCE, url: d.seal(pathToFileURL(copy).toString()) }] })
  await tidy(d)
  return { ok: true, id, name: label }
}

/** copies no calendar points at any more (removed in Settings, or replaced) */
export async function tidy(d: { file: string; dir: string; open: (sealed: string) => string }) {
  if (!existsSync(d.dir)) return
  const used = new Set<string>()
  for (const l of (loadSettings(d.file).calendarLinks ?? []) as Stored[]) {
    try { const u = d.open(l.url); if (u.startsWith('file:')) used.add(resolve(fileURLToPath(u))) } catch { /* sealed with another key */ }
  }
  for (const f of await readdir(d.dir)) {
    const p = resolve(join(d.dir, f))
    if (f.endsWith('.ics') && !used.has(p)) await rm(p, { force: true })
  }
}
