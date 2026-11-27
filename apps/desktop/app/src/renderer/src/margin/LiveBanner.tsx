import { useEffect, useState } from 'react'
import type { WidgetView } from '../../../shared/types'

/**
 * Margin: while it listens, every screen says so. A signal line across the top of the window, and a pill at the top
 * centre with the mark's bars moving to the sound, the note's name, the time, and Pause and Stop. Orange means live
 * audio (design/README.md), so it is orange only while recording.
 */
export function LiveBanner({ go, route }: { go: (r: string) => void; route: string }) {
  const [view, setView] = useState<WidgetView | null>(null)
  const [level, setLevel] = useState(0)
  const [, tick] = useState(0)
  useEffect(() => {
    let live = true
    void window.yogurt.widget.state().then((v) => { if (live) setView(v) }).catch(() => {})
    const off = window.yogurt.widget.onState((v) => setView(v))
    const offLevel = window.yogurt.widget.onLevel((lv) => setLevel(Math.max(lv.me ?? 0, lv.them ?? 0)))
    const timer = setInterval(() => tick((n) => n + 1), 500)
    return () => { live = false; off(); offLevel(); clearInterval(timer) }
  }, [])
  if (!view || view.kind !== 'recording') return null
  const paused = !!view.paused
  const ms = view.elapsedMs + (paused ? 0 : Math.max(0, Date.now() - view.at))
  const s = Math.floor(ms / 1000), time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const here = route === `/note/${view.meetingId}`
  const bars = [0.55, 1, 0.55].map((base) => paused ? base : Math.max(0.3, Math.min(1, base * (0.45 + level * 2.2))))
  return <>
    <div className="mg-live-line" data-paused={paused} aria-hidden="true" />
    <div className="mg-live-banner no-drag" data-paused={paused} role="status" data-testid="margin-live-banner">
      <span className="mg-live-bars" aria-hidden="true">{bars.map((h, i) => <span key={i} style={{ transform: `scaleY(${h})` }} />)}</span>
      <span className="mg-live-state">{paused ? 'Paused' : 'Recording'}</span>
      <button type="button" className="mg-live-title" onClick={() => go(`/note/${view.meetingId}`)} title={here ? undefined : 'Open the note'} disabled={here}>{view.title || 'Untitled'}</button>
      <span className="mg-live-time">{time}</span>
      <button type="button" className="mg-live-btn" onClick={() => void window.yogurt.meetings.setPaused(view.meetingId, !paused)}>{paused ? 'Resume' : 'Pause'}</button>
      <button type="button" className="mg-live-btn mg-live-stop" onClick={() => window.yogurt.meetings.stop(view.meetingId)}>Stop</button>
    </div>
  </>
}
