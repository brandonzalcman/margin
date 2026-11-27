// Shared pieces for the product clips. Colours are the design system's CSS variables (design/tokens.css), so a clip
// follows the page's light or dark theme. Everything moves from useCurrentFrame(): no CSS transitions or animations,
// which a render would not capture.
import type { CSSProperties, ReactNode } from 'react'
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'

export const ease = Easing.bezier(0.16, 1, 0.3, 1)
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

/** 0 → 1 between two frames, eased */
export const progress = (frame: number, from: number, to: number) => interpolate(frame, [from, to], [0, 1], { ...clamp, easing: ease })

/** what has been typed of `text` by this frame, at `cps` characters a second */
export const typed = (text: string, frame: number, start: number, fps: number, cps = 28) =>
  text.slice(0, Math.max(0, Math.floor(((frame - start) / fps) * cps)))

/** true when the composition is portrait: the clips lay out for a phone */
export const useTall = () => {
  const { width, height } = useVideoConfig()
  return height > width
}

/** fades everything out over the last half second, so the loop starts clean */
export const LoopFade = ({ children }: { children: ReactNode }) => {
  const frame = useCurrentFrame()
  const { durationInFrames, fps } = useVideoConfig()
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: interpolate(frame, [0, 8, durationInFrames - 0.5 * fps, durationInFrames - 1], [0, 1, 1, 0], clamp),
      }}
    >
      {children}
    </div>
  )
}

/** a window of the app: raised ground, hairline border, large radius */
export const Window = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => (
  <div
    style={{
      background: 'var(--surface)',
      border: '1px solid var(--line)',
      borderRadius: 16,
      boxShadow: 'var(--shadow-sheet)',
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      ...style,
    }}
  >
    {children}
  </div>
)

/** the title bar's three quiet dots and a caption */
export const TitleBar = ({ title }: { title: string }) => (
  <div
    style={{
      height: 40,
      flex: '0 0 40px',
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '0 16px',
      borderBottom: '1px solid var(--line)',
      background: 'var(--surface-raised)',
    }}
  >
    {[0, 1, 2].map((i) => (
      <span key={i} style={{ width: 11, height: 11, borderRadius: 99, background: 'var(--line)' }} />
    ))}
    <span style={{ marginLeft: 10, font: 'var(--text-caption)', color: 'var(--ink-muted)' }}>{title}</span>
  </div>
)

/**
 * The mark's three bars. While `live`, they move (Margin is listening) and are signal orange; otherwise they rest in
 * ink-muted. The motion comes from the frame, so a reduced-motion still shows them at rest.
 */
export const Bars = ({ live, size = 16 }: { live: boolean; size?: number }) => {
  const frame = useCurrentFrame()
  const w = Math.max(3, Math.round(size / 5))
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: w, height: size }}>
      {[0, 1, 2].map((i) => {
        const base = i === 1 ? 1 : 0.5
        const k = live ? 0.55 + 0.45 * Math.abs(Math.sin(frame / 5 + i * 1.3)) : 1
        return (
          <span
            key={i}
            style={{
              width: w,
              height: size * base * k,
              borderRadius: 99,
              background: live ? 'var(--signal)' : 'var(--ink-muted)',
            }}
          />
        )
      })}
    </span>
  )
}

/** the recording pill: bars, a state word, and the timer */
export const Pill = ({ live, label, time }: { live: boolean; label: string; time?: string }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 10,
      height: 36,
      padding: '0 14px',
      borderRadius: 999,
      background: live ? 'var(--signal-soft)' : 'var(--surface-raised)',
      color: live ? 'var(--signal-text)' : 'var(--ink-muted)',
      font: '600 15px/20px var(--font-ui)',
      whiteSpace: 'nowrap',
    }}
  >
    <Bars live={live} />
    {label}
    {time ? <span style={{ font: '500 14px/20px var(--font-mono)', fontVariantNumeric: 'tabular-nums' }}>{time}</span> : null}
  </span>
)

/** a status or tag chip */
export const Chip = ({ children, tone = 'muted', style }: { children: ReactNode; tone?: 'muted' | 'ink' | 'positive'; style?: CSSProperties }) => (
  <span
    style={{
      display: 'inline-block',
      font: '600 12px/16px var(--font-ui)',
      letterSpacing: '0.02em',
      padding: '3px 8px',
      borderRadius: 6,
      border: `1px solid ${tone === 'ink' ? 'var(--ink)' : tone === 'positive' ? 'var(--positive)' : 'var(--line)'}`,
      color: tone === 'ink' ? 'var(--ink)' : tone === 'positive' ? 'var(--positive)' : 'var(--ink-muted)',
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    {children}
  </span>
)

/** a blinking text caret, timed by frames */
export const Caret = ({ on = true }: { on?: boolean }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const visible = on && Math.floor(frame / (fps * 0.5)) % 2 === 0
  return (
    <span
      style={{
        display: 'inline-block',
        width: 2,
        height: '1.1em',
        marginLeft: 1,
        verticalAlign: '-0.15em',
        background: 'var(--ink)',
        opacity: visible ? 1 : 0,
      }}
    />
  )
}

/** a pointer, drawn in ink with a surface outline so it reads on both grounds */
export const Pointer = ({ x, y, down }: { x: number; y: number; down: boolean }) => (
  <svg
    width={22}
    height={28}
    viewBox="0 0 22 28"
    style={{ position: 'absolute', left: x, top: y, scale: down ? '0.9' : '1', transformOrigin: '2px 2px', zIndex: 5 }}
  >
    <path d="M2 2 L2 22 L7.5 17 L11 25.5 L14.5 24 L11 15.8 L18.5 15.8 Z" fill="var(--ink)" stroke="var(--surface)" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
)

/** a checkbox like the ActionItem component's */
export const Check = () => (
  <span style={{ width: 18, height: 18, flex: '0 0 18px', marginTop: 2, borderRadius: 5, border: '1.5px solid var(--ink-muted)' }} />
)
