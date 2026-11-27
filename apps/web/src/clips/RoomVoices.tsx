// Hybrid meetings: people on Teams keep the names Teams shows; the voices in the room are told apart on the Mac
// (Person 1, Person 2…). Name one once and every line of it takes the name.
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { LoopFade, Pointer, progress, TitleBar, typed, useTall, Window } from './ui'

type Who = 'you' | 'p1' | 'p2' | 'sam' | 'lee'

const TURNS: { who: Who; time: string; text: string }[] = [
  { who: 'p1', time: '00:12', text: 'The third-quarter numbers are in the pack.' },
  { who: 'sam', time: '00:19', text: 'Can we take the budget first?' },
  { who: 'p2', time: '00:23', text: 'Fine by me. It starts on page four.' },
  { who: 'p1', time: '00:31', text: 'Then hiring, after the break.' },
  { who: 'you', time: '00:36', text: "I'll keep time." },
]

export const RoomVoices = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const tall = useTall()
  const t = (s: number) => Math.round(s * fps)

  // Person 1 is named first, then Person 2
  const named1 = progress(frame, t(4.3), t(4.8))
  const named2 = progress(frame, t(7.3), t(7.8))
  const typing1 = typed('Maya Lindqvist', frame, t(2.4), fps, 12)
  const typing2 = typed('Tom Hale', frame, t(6.1), fps, 12)
  const pop1 = frame >= t(2.0) && frame < t(4.3)
  const pop2 = frame >= t(5.8) && frame < t(7.3)

  const label = (w: Who, p: 'chip' | 'line') => {
    if (w === 'you') return 'You'
    if (w === 'sam') return 'Sam Okafor'
    if (w === 'lee') return 'Lee Chen'
    const n = w === 'p1' ? named1 : named2
    const before = w === 'p1' ? 'Person 1' : 'Person 2'
    const after = w === 'p1' ? (p === 'chip' ? 'Maya Lindqvist' : 'Maya') : p === 'chip' ? 'Tom Hale' : 'Tom'
    return (
      <span style={{ display: 'inline-grid' }}>
        <span style={{ gridArea: '1 / 1', opacity: 1 - n }}>{before}</span>
        <span style={{ gridArea: '1 / 1', opacity: n, color: 'var(--ink)' }}>{after}</span>
      </span>
    )
  }

  // the pointer: rests, goes to Person 1's chip, to Save, then to Person 2's chip and Save
  const px = interpolate(frame, [0, t(1.2), t(1.9), t(3.6), t(4.1), t(5.0), t(5.7), t(6.6), t(7.1)], tall ? [380, 380, 146, 146, 133, 133, 262, 262, 213] : [640, 640, 164, 164, 203, 203, 280, 280, 313], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: (x) => 1 - Math.pow(1 - x, 3),
  })
  const py = interpolate(frame, [0, t(1.2), t(1.9), t(3.6), t(4.1), t(5.0), t(5.7), t(6.6), t(7.1)], tall ? [560, 560, 194, 194, 306, 306, 194, 194, 306] : [460, 460, 196, 196, 302, 302, 196, 196, 302], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: (x) => 1 - Math.pow(1 - x, 3),
  })
  const down = (frame >= t(1.9) && frame < t(2.05)) || (frame >= t(4.1) && frame < t(4.3)) || (frame >= t(5.7) && frame < t(5.85)) || (frame >= t(7.1) && frame < t(7.3))

  const popover = (open: boolean, value: string, left: number) => (
    <div
      style={{
        position: 'absolute',
        left,
        top: tall ? 186 : 184,
        width: 260,
        padding: 14,
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 12,
        boxShadow: 'var(--shadow-sheet)',
        opacity: open ? 1 : 0,
        zIndex: 4,
      }}
    >
      <div style={{ height: 38, display: 'flex', alignItems: 'center', padding: '0 10px', border: '1px solid var(--line)', borderRadius: 8, font: 'var(--text-body)', color: 'var(--ink)' }}>
        {value}
        <span style={{ display: 'inline-block', width: 2, height: 18, marginLeft: 1, background: 'var(--ink)' }} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <span style={{ height: 34, padding: '0 12px', display: 'inline-flex', alignItems: 'center', borderRadius: 8, background: 'var(--ink)', color: 'var(--surface)', font: 'var(--text-callout)', fontSize: 14 }}>Save name</span>
        <span style={{ height: 34, padding: '0 12px', display: 'inline-flex', alignItems: 'center', borderRadius: 8, border: '1px solid var(--line)', color: 'var(--ink)', font: 'var(--text-callout)', fontSize: 14 }}>This is me</span>
      </div>
    </div>
  )

  const chip = (w: Who) => (
    <span
      key={w}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        height: 32,
        padding: '0 12px',
        borderRadius: 8,
        border: '1px solid var(--line)',
        background: 'var(--surface-raised)',
        font: '600 14px/20px var(--font-ui)',
        color: w === 'p1' || w === 'p2' ? 'var(--ink-muted)' : 'var(--ink)',
        whiteSpace: 'nowrap',
      }}
    >
      {label(w, 'chip')}
    </span>
  )

  return (
    <AbsoluteFill name="Voices in the room" style={{ background: 'transparent' }}>
      <LoopFade>
        <AbsoluteFill style={{ padding: tall ? 20 : 28 }}>
          <Window style={{ flex: 1, position: 'relative' }}>
            <TitleBar title="Margin" />
            <div style={{ padding: tall ? '26px 24px' : '30px 44px', position: 'relative', flex: 1 }}>
              <div style={{ font: 'var(--text-title-1)', letterSpacing: '-0.03em', color: 'var(--ink)' }}>Board review</div>
              <div style={{ font: 'var(--text-caption)', color: 'var(--ink-muted)', marginTop: 6 }}>Today at 14:00, in the boardroom and on Teams</div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: tall ? 14 : 28, marginTop: 22 }}>
                <div>
                  <div style={{ font: 'var(--text-caption)', color: 'var(--ink-muted)', marginBottom: 8 }}>In the room</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{(['you', 'p1', 'p2'] as Who[]).map(chip)}</div>
                </div>
                <div>
                  <div style={{ font: 'var(--text-caption)', color: 'var(--ink-muted)', marginBottom: 8 }}>On Teams</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{(['sam', 'lee'] as Who[]).map(chip)}</div>
                </div>
              </div>

              <div style={{ marginTop: tall ? 64 : 26, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                {TURNS.map((turn, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: tall ? '92px minmax(0, 1fr)' : '120px minmax(0, 1fr)',
                      gap: 12,
                      padding: '7px 0',
                      opacity: progress(frame, t(0.2 + i * 0.15), t(0.6 + i * 0.15)),
                    }}
                  >
                    <div>
                      <div style={{ font: '600 14px/22px var(--font-ui)', color: turn.who === 'p1' || turn.who === 'p2' ? 'var(--ink-muted)' : 'var(--ink)' }}>{label(turn.who, 'line')}</div>
                      <div style={{ font: 'var(--text-timestamp)', color: 'var(--ink-muted)' }}>{turn.time}</div>
                    </div>
                    <div style={{ font: 'var(--text-body)', fontSize: 16, lineHeight: '22px', color: 'var(--ink)' }}>{turn.text}</div>
                  </div>
                ))}
              </div>

              {popover(pop1, typing1, tall ? 70 : 140)}
              {popover(pop2, typing2, tall ? 150 : 250)}
              <div
                style={{
                  position: 'absolute',
                  left: tall ? 24 : 44,
                  bottom: tall ? 22 : 26,
                  font: 'var(--text-caption)',
                  color: 'var(--ink-muted)',
                  opacity: progress(frame, t(8.2), t(8.7)),
                }}
              >
                Maya and Tom will be recognised in later meetings.
              </div>
            </div>
            <Pointer x={px} y={py} down={down} />
          </Window>
        </AbsoluteFill>
      </LoopFade>
    </AbsoluteFill>
  )
}

