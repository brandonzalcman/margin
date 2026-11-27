// The README's screenshots, from a throwaway profile with made-up meetings (nothing from your own Margin is read).
// Each is then set in a window frame on a transparent background, so it sits well on GitHub's light and dark pages,
// and the logo lockup is drawn the same way. Build first (npx electron-vite build), then:
//   TZ=Australia/Melbourne MARGIN_README_SHOTS=../../../docs/assets npx playwright test e2e/marginReadmeScreenshots.spec.ts
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { _electron as electron, chromium, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const out = process.env.MARGIN_README_SHOTS
test.skip(!out, 'Set MARGIN_README_SHOTS to the folder the screenshots go in.')

// 4 pm in Melbourne (the run sets TZ=Australia/Melbourne)
const noon = Date.parse('2026-11-19T05:00:00Z')
const min = 60_000, hour = 60 * min
type Theme = 'light' | 'dark'

const BOARD = {
  title: 'Board review', start: noon - 2 * hour - 30 * min, length: 48 * min,
  attendees: [{ name: 'Sam Okafor', email: 'sam@northwind.example' }, { name: 'Lee Chen', email: 'lee@northwind.example' }],
  mine: 'budget first\nhiring after the break\nPriya: revised quote?',
  enhanced: `## Budget
- The third-quarter numbers are in the board pack; spend is 4% under plan.
- The budget was taken first, starting on page four.
- Marketing's underspend moves to the hiring line, pending Sam's sign-off.

## Hiring
- Two engineering roles open in January; Tom will draft the descriptions.
- Maya wants a single interview loop for both roles.

## Clients
- Priya will send Northwind the revised quote by Wednesday.
- The site visit moves to the week of 7 December.`,
  tags: ['board', 'client-northwind'],
  transcript: [
    ['them', 12, 'Sam Okafor', 'Can we take the budget first?'],
    ['me', 16, null, "Sure. Maya, do you want to start?"],
    ['me', 19, 'Maya Lindqvist', 'The third-quarter numbers are in the pack. We came in four percent under plan.'],
    ['me', 27, 'Person 2', 'Fine by me. It starts on page four.'],
    ['them', 34, 'Lee Chen', 'Is the underspend all marketing?'],
    ['me', 39, 'Maya Lindqvist', "Mostly. I'd like to move it to hiring, if Sam signs off."],
    ['them', 46, 'Sam Okafor', "I'm happy with that. Send me the numbers."],
    ['me', 52, null, "I'll keep time. Hiring after the break."],
  ] as const,
}

const OTHERS = [
  { title: 'Northwind site walk', ago: 25 * hour, length: 22, tags: ['client-northwind', 'site'], people: ['Priya Shah'],
    enhanced: '## Site walk\n- The lock on bay four is broken; it needs a new padlock.\n- The north gate camera is offline.\n## Next steps\n- Replace the bay four padlock.' },
  { title: 'Design crit', ago: 29 * hour, length: 35, tags: ['design'], people: ['Nina Park', 'Lincoln Ade'],
    enhanced: '## Onboarding\n- The second screen asks for too much at once.\n## Next steps\n- Split the permissions step in two.' },
  { title: 'Weekly sync', ago: 3 * 24 * hour + 6 * hour, length: 30, tags: [], people: ['Maya Lindqvist', 'Tom Hale', 'Priya Shah'],
    enhanced: '## Updates\n- The iPhone app is in TestFlight.\n## Next steps\n- Share the build with the team.' },
  { title: '1:1 with Priya', ago: 4 * 24 * hour + 2 * hour, length: 25, tags: ['follow-up'], people: ['Priya Shah'],
    enhanced: '## Priya\n- Wants to own the Northwind account.\n## Next steps\n- Introduce Priya to Sam.' },
]

async function launch(theme: Theme) {
  const profile = mkdtempSync(join(tmpdir(), 'margin-readme-'))
  writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme, myName: 'Alex' }))
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js')], env: {
    ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'en-AU', MARGIN_ICLOUD: '0',
  } })
  const page = await app.firstWindow()
  await page.emulateMedia({ colorScheme: null })
  await page.clock.setFixedTime(noon)
  await app.evaluate((_e, at) => {
    const fake = (globalThis as unknown as { __fake__: { calendarEvents(e: unknown[]): void } }).__fake__
    const ev = (id: string, title: string, from: number, mins: number, people: string[]) => ({ id, title, calendar: 'Work',
      attendees: people.map(name => ({ name, email: null })), start: new Date(from).toISOString(), end: new Date(from + mins * 60_000).toISOString() })
    fake.calendarEvents([
      ev('quote', 'Northwind quote review', at + 30 * 60_000, 30, ['Priya Shah', 'Sam Okafor']),
      ev('hiring', 'Hiring sync', at + 18 * 3_600_000, 45, ['Maya Lindqvist', 'Tom Hale']),
      ev('standup', 'Team standup', at + 17 * 3_600_000, 15, ['Maya Lindqvist', 'Tom Hale', 'Priya Shah']),
    ])
  }, noon)
  await expect(page.getByTestId('home')).toBeVisible()
  return { app, page, profile }
}

function seed(profile: string) {
  const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
  const ids: Record<string, string> = {}
  try {
    const meeting = db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state,app) VALUES (?,?,?,?,?,'done',?)")
    const note = db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)')
    const tag = db.prepare('INSERT INTO margin_tags (meeting_id,tag,added_at) VALUES (?,?,?)')
    const seg = db.prepare('INSERT INTO segments (meeting_id,track,start_ms,end_ms,text,speaker) VALUES (?,?,?,?,?,?)')
    const action = db.prepare(`INSERT INTO margin_actions (id,meeting_id,type,title,detail,quote,at_ms,owner,priority,repo,status,pr_url,status_note,source,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,NULL,?,NULL,NULL,'extracted',?,?)`)
    const voice = db.prepare('INSERT INTO margin_meeting_voices (meeting_id,speaker,label,me,via,seconds,embedding,voice_id) VALUES (?,?,?,?,?,?,?,NULL)')

    const b = randomUUID(); ids.board = b
    meeting.run(b, BOARD.title, BOARD.start, BOARD.start + BOARD.length, JSON.stringify(BOARD.attendees), 'Microsoft Teams')
    note.run(b, BOARD.mine, BOARD.enhanced)
    BOARD.tags.forEach((t, i) => tag.run(b, t, noon + i))
    for (const [track, s, speaker, text] of BOARD.transcript) seg.run(b, track, s * 1000, s * 1000 + 3500, text, speaker)
    action.run(randomUUID(), b, 'task', 'Send Northwind the revised quote', 'By Wednesday.', "I'll get the revised quote to Northwind by Wednesday.", 40_000, 'Priya', 'high', 'proposed', noon, noon)
    action.run(randomUUID(), b, 'task', 'Draft the two engineering job descriptions', 'For the January roles.', "I'll draft both descriptions.", 50_000, 'Tom', 'normal', 'proposed', noon, noon)
    action.run(randomUUID(), b, 'decision', "Move marketing's underspend to hiring", 'Pending Sam signing off the numbers.', "I'm happy with that.", 46_000, 'Sam Okafor', 'normal', 'approved', noon, noon)
    voice.run(b, 0, 'You', 1, 'me', 140, '[]')
    voice.run(b, 1, 'Maya Lindqvist', 0, 'room', 410, '[]')
    voice.run(b, 2, 'Person 2', 0, 'room', 190, '[]')

    for (const o of OTHERS) {
      const id = randomUUID(); ids[o.title] = id
      const start = noon - o.ago
      meeting.run(id, o.title, start, start + o.length * min, JSON.stringify(o.people.map(name => ({ name, email: null }))), null)
      note.run(id, '', o.enhanced)
      o.tags.forEach((t, i) => tag.run(id, t, start + i))
    }
  } finally { db.close() }
  return ids
}

async function shot(page: Page, name: string, theme: Theme) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.allSettled(document.getAnimations().map(a => a.finished))
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
  raw.set(`${name}-${theme}`, await page.screenshot({ animations: 'disabled' }))
}

const raw = new Map<string, Buffer>()
const COLORS = { light: { ink: '#0F1115', line: 'rgba(15,17,21,0.10)' }, dark: { ink: '#F2F3F5', line: 'rgba(255,255,255,0.12)' } }
const manrope = () => readFileSync(join(import.meta.dirname, '../../../web/public/fonts/Manrope.ttf')).toString('base64')

/** frames each screenshot as a Mac window, and draws the logo lockup, on transparent backgrounds */
async function compose() {
  const dir = resolve(out!)
  mkdirSync(dir, { recursive: true })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1200, height: 900 } })
    const font = `@font-face{font-family:Manrope;src:url(data:font/ttf;base64,${manrope()}) format('truetype');font-weight:200 800}`
    for (const [name, png] of raw) {
      const theme = name.endsWith('dark') ? 'dark' : 'light'
      await page.setContent(`<style>html,body{margin:0;background:transparent}
        .pad{padding:24px 40px 56px;display:inline-block}
        .win{position:relative;width:1100px;border-radius:12px;overflow:hidden;box-shadow:0 0 0 1px ${COLORS[theme].line},0 24px 48px -12px rgba(0,0,0,${theme === 'dark' ? 0.6 : 0.22}),0 4px 12px rgba(0,0,0,0.08)}
        .win img{display:block;width:1100px}
        .lights{position:absolute;left:20px;top:20px;display:flex;gap:8px}
        .lights i{width:12px;height:12px;border-radius:50%;display:block;box-shadow:inset 0 0 0 0.5px rgba(0,0,0,0.15)}
        </style><div class="pad"><div class="win"><img src="data:image/png;base64,${png.toString('base64')}">
        <div class="lights"><i style="background:#FF5F57"></i><i style="background:#FEBC2E"></i><i style="background:#28C840"></i></div></div></div>`)
      await page.waitForFunction(() => [...document.images].every(i => i.complete))
      await page.locator('.pad').screenshot({ path: join(dir, `${name}.png`), omitBackground: true })
    }
    for (const theme of ['light', 'dark'] as const) {
      const icon = readFileSync(join(import.meta.dirname, `../../../../design/assets/Logos/margin-icon-${theme === 'dark' ? 'light' : 'dark'}.svg`), 'utf8')
      await page.setContent(`<style>${font}html,body{margin:0;background:transparent}
        .lockup{display:inline-flex;align-items:center;gap:22px;padding:8px 12px}
        .lockup svg{width:88px;height:88px;display:block}
        .word{font:800 92px/1 Manrope;letter-spacing:-0.045em;color:${COLORS[theme].ink};padding-bottom:14px}
        .i{position:relative;display:inline-block}
        .dot{position:absolute;left:50%;top:0.02em;width:0.16em;height:0.25em;translate:-50% 0;border-radius:999px;background:#F97316}
        </style><div class="lockup">${icon}<span class="word">marg<span class="i">ı<span class="dot"></span></span>n</span></div>`)
      await page.evaluate(() => document.fonts.ready)
      await page.locator('.lockup').screenshot({ path: join(dir, `logo-${theme}.png`), omitBackground: true })
    }
  } finally { await browser.close() }
}

test.afterAll(async () => { if (raw.size) await compose() })

for (const theme of ['light', 'dark'] as const) test(`README screenshots in ${theme}`, async () => {
  test.setTimeout(120_000)
  const { app, page, profile } = await launch(theme)
  try {
    seed(profile)
    await page.reload()
    await expect(page.getByTestId('past-note').first()).toBeVisible()
    await shot(page, 'home', theme)

    await page.getByTestId('past-note').filter({ hasText: BOARD.title }).locator('.native-meeting-link').click()
    await expect(page.getByTestId('note-enhanced-editor')).toBeVisible()
    await page.waitForTimeout(600)
    await shot(page, 'note', theme)

    await page.getByRole('tab', { name: 'Transcript' }).click()
    await expect(page.getByText('Can we take the budget first?')).toBeVisible()
    await page.waitForTimeout(400)
    await shot(page, 'transcript', theme)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})

export type { ElectronApplication }
