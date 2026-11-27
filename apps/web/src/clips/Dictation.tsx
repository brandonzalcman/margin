// Dictation in any app: hold Right Option, speak, let go. The words are heard on the Mac, the filler words come out,
// and the rest is typed where the cursor is, here an email.
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion'
import { Caret, LoopFade, Pill, progress, TitleBar, typed, useTall, Window } from './ui'

const SAID = "Hi Dana, the site visit is, um, moving to Friday at ten. Uh, I'll bring the revised quote."
const TYPED = "Hi Dana, the site visit is moving to Friday at ten. I'll bring the revised quote."

export const Dictation = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const tall = useTall()
  const t = (s: number) => Math.round(s * fps)

  const held = frame >= t(1) && frame < t(5.6)
  const pillIn = progress(frame, t(1), t(1.3)) * (1 - progress(frame, t(5.6), t(6)))
  const heard = typed(SAID, frame, t(1.2), fps, 22)
  const body = typed(TYPED, frame, t(5.8), fps, 60)

  const key = (id: string, label: string, w: number, on = false) => (
    <span
      key={id}
      style={{
        width: w,
        height: 52,
        flex: `0 0 ${w}px`,
        borderRadius: 9,
        border: '1px solid var(--line)',
        background: on ? 'var(--ink)' : 'var(--surface)',
        color: on ? 'var(--surface)' : 'var(--ink-muted)',
        font: '500 13px/16px var(--font-ui)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: id === 'ropt' ? 'flex-end' : 'flex-start',
        padding: '0 9px 8px',
        boxShadow: on ? 'none' : '0 1px 0 var(--line)',
        translate: on ? '0px 1px' : '0px 0px',
      }}
    >
      {label}
    </span>
  )

  const field = (name: string, value: string) => (
    <div style={{ display: 'flex', gap: 10, padding: '12px 0', borderBottom: '1px solid var(--line)', font: 'var(--text-body)', fontSize: 16 }}>
      <span style={{ color: 'var(--ink-muted)', width: 64 }}>{name}</span>
      <span style={{ color: 'var(--ink)' }}>{value}</span>
    </div>
  )

  return (
    <AbsoluteFill name="Dictation" style={{ background: 'transparent' }}>
      <LoopFade>
        <AbsoluteFill style={{ padding: tall ? 20 : 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Window style={{ flex: 1, position: 'relative' }}>
            <TitleBar title="New message" />
            <div style={{ padding: tall ? '8px 22px' : '10px 32px', flex: 1 }}>
              {field('To', 'dana@acme.example')}
              {field('Subject', 'Friday site visit')}
              <div style={{ paddingTop: 18, font: 'var(--text-note)', fontSize: 19, lineHeight: '29px', color: 'var(--ink)' }}>
                {body}
                <Caret on={!held} />
              </div>
            </div>
            <div
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 22,
                width: tall ? 'calc(100% - 40px)' : 560,
                translate: `-50% ${(1 - pillIn) * 10}px`,
                opacity: pillIn,
                background: 'var(--surface)',
                border: '1px solid var(--line)',
                borderRadius: 18,
                boxShadow: 'var(--shadow-sheet)',
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <Pill live={held} label="Listening" />
              <div style={{ font: 'var(--text-body)', fontSize: 16, color: 'var(--ink-muted)', minHeight: 44 }}>{heard}</div>
            </div>
          </Window>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            {tall ? null : key('lctrl', 'control', 78)}
            {tall ? null : key('lopt', 'option', 78)}
            {key('lcmd', 'command', 92)}
            {key('space', '', tall ? 140 : 300)}
            {key('rcmd', 'command', 92)}
            {key('ropt', 'option', 78, held)}
          </div>
        </AbsoluteFill>
      </LoopFade>
    </AbsoluteFill>
  )
}
