// Mac and iPhone in step through iCloud Drive: a site walk recorded on the iPhone shows up on the Mac, and a line
// added on the Mac shows up on the iPhone.
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { Bars, LoopFade, Pill, progress, TitleBar, typed, useTall, Window } from './ui'

const AI = ['North stair needs a second handrail before handover.', 'Lift lobby tiles are cracked near the east door.']
const MINE = 'ask Sam for the tile batch number'

export const Sync = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const tall = useTall()
  const t = (s: number) => Math.round(s * fps)

  const recording = frame < t(3)
  const elapsed = interpolate(frame, [t(0.4), t(3)], [0, 4 * 60 + 12], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const clock = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}`
  const arrived = progress(frame, t(3.6), t(4.1))
  const mine = typed(MINE, frame, t(5.4), fps, 20)
  const onPhone = progress(frame, t(7.4), t(7.8))

  const row = (title: string, meta: string, on: boolean) => (
    <div style={{ padding: '10px 12px', borderRadius: 10, background: on ? 'var(--surface)' : 'transparent', border: on ? '1px solid var(--line)' : '1px solid transparent' }}>
      <div style={{ font: 'var(--text-callout)', color: 'var(--ink)' }}>{title}</div>
      <div style={{ font: 'var(--text-caption)', color: 'var(--ink-muted)' }}>{meta}</div>
    </div>
  )

  const noteLines = (size: number, withMine: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {AI.map((l) => (
        <p key={l} style={{ margin: 0, font: 'var(--text-note)', fontSize: size, lineHeight: 1.5, color: 'var(--ink-ai)' }}>
          {l}
        </p>
      ))}
      <p style={{ margin: 0, font: 'var(--text-note)', fontSize: size, lineHeight: 1.5, color: 'var(--ink)', minHeight: size * 1.5 }}>{withMine}</p>
    </div>
  )

  const phoneW = tall ? 220 : 270
  const phoneH = tall ? 440 : 560

  return (
    <AbsoluteFill name="Mac and iPhone" style={{ background: 'transparent' }}>
      <LoopFade>
        <AbsoluteFill style={{ padding: tall ? 20 : 28 }}>
          <Window style={{ position: 'absolute', left: tall ? 20 : 28, top: tall ? 20 : 28, width: tall ? 'calc(100% - 40px)' : 620, height: tall ? 420 : 'calc(100% - 56px)' }}>
            <TitleBar title="Margin" />
            <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
              <div style={{ width: tall ? 0 : 200, display: tall ? 'none' : 'flex', flexDirection: 'column', gap: 4, padding: 10, background: 'var(--surface-raised)', borderRight: '1px solid var(--line)' }}>
                <div style={{ display: 'grid', gridTemplateRows: `${arrived}fr`, opacity: arrived }}>
                  <div style={{ minHeight: 0, overflow: 'hidden' }}>{row('Site walk', 'From iPhone, 4 min', true)}</div>
                </div>
                {row('Acme weekly', 'Today, 23 min', false)}
                {row('Board review', 'Yesterday, 48 min', false)}
              </div>
              <div style={{ flex: 1, padding: tall ? '24px 24px' : '28px 30px', opacity: arrived }}>
                <div style={{ font: 'var(--text-title-1)', letterSpacing: '-0.03em', color: 'var(--ink)' }}>Site walk</div>
                <div style={{ font: 'var(--text-caption)', color: 'var(--ink-muted)', margin: '6px 0 18px' }}>Recorded on iPhone, 4 min</div>
                <div style={{ maxWidth: tall ? 300 : undefined }}>{noteLines(17, mine)}</div>
              </div>
            </div>
          </Window>

          {/* the iPhone */}
          <div
            style={{
              position: 'absolute',
              right: tall ? 20 : 28,
              bottom: tall ? 20 : 28,
              width: phoneW,
              height: phoneH,
              borderRadius: 44,
              background: 'var(--brand-ink)',
              padding: 9,
              boxShadow: 'var(--shadow-sheet)',
            }}
          >
            <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 36, background: 'var(--surface)', overflow: 'hidden', padding: '46px 18px 18px' }}>
              <div style={{ position: 'absolute', top: 12, left: '50%', translate: '-50% 0px', width: 84, height: 24, borderRadius: 99, background: 'var(--brand-ink)' }} />
              {recording || onPhone < 1 ? (
                <div style={{ opacity: 1 - onPhone, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, paddingTop: tall ? 40 : 70 }}>
                  <div style={{ font: 'var(--text-title-2)', color: 'var(--ink)' }}>Site walk</div>
                  <Bars live={recording} size={40} />
                  <Pill live={recording} label={recording ? 'Recording' : 'Saved, 4 min'} time={recording ? clock : undefined} />
                </div>
              ) : null}
              <div style={{ position: 'absolute', inset: '46px 18px 18px', opacity: onPhone }}>
                <div style={{ font: '800 24px/30px var(--font-display)', letterSpacing: '-0.03em', color: 'var(--ink)' }}>Site walk</div>
                <div style={{ font: 'var(--text-caption)', color: 'var(--positive)', margin: '4px 0 14px' }}>Synced with your Mac</div>
                {noteLines(tall ? 14 : 15, MINE)}
              </div>
            </div>
          </div>
        </AbsoluteFill>
      </LoopFade>
    </AbsoluteFill>
  )
}
