// A meeting becomes a note: Margin listens (the live transcript under the note), you jot three rough lines in your
// ink, the call ends, and Margin fills in the rest in the AI's ink, then lists the actions.
import { AbsoluteFill, Interactive, interpolate, Sequence, useCurrentFrame, useVideoConfig } from 'remotion'
import { Check, Chip, LoopFade, Pill, progress, TitleBar, typed, useTall, Window } from './ui'

const TURNS = [
  { who: 'Dana', text: "We've moved the site visit to Friday." },
  { who: 'Priya', text: 'I can get the revised quote over by Wednesday.' },
  { who: 'You', text: "Good. Let's keep this to stage one for now." },
]

const LINES = [
  { mine: 'site visit fri', ai: 'The site visit moved to Friday 5 December. Dana will confirm access by Thursday.' },
  { mine: 'quote from priya', ai: 'Priya sends the revised quote by Wednesday, with stage two priced separately.' },
  { mine: 'stage 1 only', ai: 'Scope stays at stage one until the board meets in January.' },
]

const ACTIONS = [
  { text: 'Send the revised quote', meta: 'Priya, Wednesday' },
  { text: 'Confirm site access for Friday', meta: 'Dana, Thursday' },
]

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export const MeetingNotes = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const tall = useTall()
  const t = (s: number) => Math.round(s * fps)

  const ended = frame >= t(5.8)
  const turn = frame < t(2.4) ? 0 : frame < t(4) ? 1 : 2
  const turnStart = [t(0.8), t(2.4), t(4)][turn]
  const elapsed = interpolate(frame, [t(0.6), t(5.6)], [0, 23 * 60 + 14], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

  return (
    <AbsoluteFill name="Meeting to notes" style={{ background: 'transparent' }}>
      <LoopFade>
        <AbsoluteFill style={{ padding: tall ? 20 : 28 }}>
          <Window style={{ flex: 1 }}>
            <TitleBar title="Margin" />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: tall ? '28px 26px 0' : '34px 48px 0', minHeight: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                <Interactive.Div name="Title" style={{ font: 'var(--text-title-1)', letterSpacing: '-0.03em', color: 'var(--ink)' }}>
                  Acme weekly
                </Interactive.Div>
                <Pill live={!ended} label={ended ? 'Call ended, 23 min' : 'Recording'} time={ended ? undefined : clock(elapsed)} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                <span style={{ font: 'var(--text-caption)', color: 'var(--ink-muted)' }}>Today at 10:00, with Dana Reyes and Priya Shah</span>
                <Chip
                  style={{
                    opacity: interpolate(frame, [t(11.2), t(11.6)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                  }}
                >
                  #client-acme
                </Chip>
              </div>

              <div style={{ marginTop: tall ? 22 : 26, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {LINES.map((l, i) => {
                  const typeAt = [t(1.2), t(2.9), t(4.4)][i]
                  const fillAt = [t(6.6), t(7.6), t(8.6)][i]
                  const p = progress(frame, fillAt, fillAt + t(0.7))
                  const mine = typed(l.mine, frame, typeAt, fps, 18)
                  const typing = !ended && frame >= typeAt && mine.length < l.mine.length
                  return (
                    <div key={l.mine}>
                      <p style={{ margin: 0, font: 'var(--text-note)', fontSize: 19, lineHeight: '28px', color: 'var(--ink)', minHeight: 28 }}>
                        {frame >= typeAt ? mine : ''}
                        {typing ? <span style={{ display: 'inline-block', width: 2, height: 20, marginLeft: 1, verticalAlign: '-3px', background: 'var(--ink)' }} /> : null}
                      </p>
                      <div style={{ display: 'grid', gridTemplateRows: `${p}fr` }}>
                        <p
                          style={{
                            margin: 0,
                            minHeight: 0,
                            overflow: 'hidden',
                            font: 'var(--text-note)',
                            fontSize: 19,
                            lineHeight: '28px',
                            color: 'var(--ink-ai)',
                            opacity: p,
                            translate: `0px ${(1 - p) * 6}px`,
                          }}
                        >
                          {l.ai}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>

              <Sequence from={t(9.8)} layout="none">
                <div style={{ marginTop: 22, opacity: progress(frame, t(9.8), t(10.2)) }}>
                  <div style={{ font: 'var(--text-title-2)', letterSpacing: '-0.02em', color: 'var(--ink)', marginBottom: 6 }}>Action items</div>
                  {ACTIONS.map((a, i) => {
                    const at = t(10.2 + i * 0.4)
                    return (
                      <div
                        key={a.text}
                        style={{
                          display: 'flex',
                          gap: 12,
                          alignItems: 'flex-start',
                          padding: '10px 0',
                          borderBottom: '1px solid var(--line)',
                          opacity: progress(frame, at, at + t(0.4)),
                          translate: `0px ${(1 - progress(frame, at, at + t(0.4))) * 6}px`,
                        }}
                      >
                        <Check />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ font: 'var(--text-body)', fontSize: 16, color: 'var(--ink-ai)' }}>{a.text}</div>
                          <div style={{ font: 'var(--text-caption)', color: 'var(--ink-muted)' }}>{a.meta}</div>
                        </div>
                        <Chip>PROPOSED</Chip>
                      </div>
                    )
                  })}
                </div>
              </Sequence>

              <div style={{ flex: 1 }} />
              {/* the live transcript, under the note while Margin listens */}
              <div style={{ display: 'grid', gridTemplateRows: `${1 - progress(frame, t(5.8), t(6.4))}fr`, margin: tall ? '0 -26px' : '0 -48px' }}>
                <div style={{ minHeight: 0, overflow: 'hidden' }}>
                  <div
                    style={{
                      display: 'flex',
                      gap: 14,
                      alignItems: 'baseline',
                      padding: tall ? '14px 26px' : '16px 48px',
                      background: 'var(--signal-soft)',
                      borderTop: '1px solid var(--line)',
                    }}
                  >
                    <span style={{ font: '600 14px/22px var(--font-ui)', color: turn === 2 ? 'var(--ink)' : 'var(--ink-muted)', flex: '0 0 auto' }}>
                      {TURNS[turn].who}
                    </span>
                    <span style={{ font: 'var(--text-body)', fontSize: 16, color: 'var(--ink)' }}>{typed(TURNS[turn].text, frame, turnStart, fps, 34)}</span>
                  </div>
                </div>
              </div>
            </div>
          </Window>
        </AbsoluteFill>
      </LoopFade>
    </AbsoluteFill>
  )
}
