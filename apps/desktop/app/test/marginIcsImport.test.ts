import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importIcsFile, localCalendarGet, tidy, IMPORTED_SOURCE } from '../src/main/margin/icsImport'
import { createCalendarLinks } from '../src/main/calendarLink'
import { loadSettings, updateSettings } from '../src/main/settings'

const ICS = (name: string, start = '20261126T010000Z') => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:${name}\r\nBEGIN:VEVENT\r\nUID:a1\r\nDTSTART:${start}\r\nDTEND:20261126T020000Z\r\nSUMMARY:Acme renewal call\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`
let dir: string, file: string, cals: string
const plain = { seal: (s: string) => s, open: (s: string) => s }
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'margin-ics-')); file = join(dir, 'settings.json'); cals = join(dir, 'calendars') })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('importing an .ics file', () => {
  it("becomes a calendar Yogurt's calendar code reads, events and all", async () => {
    const src = join(dir, 'work.ics'); writeFileSync(src, ICS('Work'))
    const r = await importIcsFile(src, { file, dir: cals, ...plain })
    expect(r).toMatchObject({ ok: true, name: 'Work' })
    const links = createCalendarLinks({ file, get: localCalendarGet(async () => { throw new Error('no network') }, cals), ...plain })
    expect(links.list()).toMatchObject([{ name: 'Work', host: IMPORTED_SOURCE }])
    const events = await links.events(Date.parse('2026-11-25T00:00:00Z'), Date.parse('2026-11-27T00:00:00Z'))
    expect(events.map((e) => e.title)).toEqual(['Acme renewal call'])
  })

  it('importing it again replaces it, and removed calendars leave no copy behind', async () => {
    const src = join(dir, 'work.ics'); writeFileSync(src, ICS('Work'))
    await importIcsFile(src, { file, dir: cals, ...plain })
    await importIcsFile(src, { file, dir: cals, ...plain })
    expect(loadSettings(file).calendarLinks).toHaveLength(1)
    expect(readdirSync(cals)).toHaveLength(1)
    updateSettings(file, { calendarLinks: [] })
    await tidy({ file, dir: cals, open: plain.open })
    expect(readdirSync(cals)).toHaveLength(0)
  })

  it('turns down what is not a calendar', async () => {
    const src = join(dir, 'notes.ics'); writeFileSync(src, 'hello')
    expect(await importIcsFile(src, { file, dir: cals, ...plain })).toEqual({ ok: false, error: 'not-calendar' })
    expect(await importIcsFile(join(dir, 'missing.ics'), { file, dir: cals, ...plain })).toEqual({ ok: false, error: 'unreadable' })
    expect(existsSync(cals)).toBe(false)
  })

  it('reads local files only inside the imported-calendars folder', async () => {
    const get = localCalendarGet(async (u) => `web:${u}`, cals)
    expect(await get('https://example.com/a.ics')).toBe('web:https://example.com/a.ics')
    await expect(get('file:///etc/hosts')).rejects.toThrow('not an imported calendar')
  })
})
