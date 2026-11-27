import { useEffect, useRef, useState } from 'react'
import type { Segment } from '../../../shared/types'

type Turn = { track: 'me' | 'them'; startMs: number; text: string; speaker: string | null; live?: boolean }
const KEEP = 12

const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const who = (t: Turn) => (t.track === 'me' || t.speaker === 'me' ? 'Me' : t.speaker && t.speaker !== 'Audio' ? t.speaker : 'Them')

/**
 * Margin: the transcript streaming under your notes while it records. Each turn as the design system's TranscriptTurn:
 * who said it (Me in ink, the other side muted) with a mono time, then the words in ink. What is being said right now
 * streams in on a signal-soft ground, word by word, and settles when the line is final.
 */
export function LiveTranscript({ id, onOpenFull }: { id: string; onOpenFull: () => void }) {
  const [final, setFinal] = useState<Turn[]>([])
  const [live, setLive] = useState<Partial<Record<'me' | 'them', Turn>>>({})
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('margin.liveTranscript') !== 'closed' } catch { return true } })
  const body = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let on = true
    const fromSegment = (s: Omit<Segment, 'id'>): Turn => ({ track: s.track, startMs: s.startMs, text: s.text, speaker: s.speaker })
    void window.yogurt.transcript.get(id, { last: KEEP }).then((lines) => { if (on) setFinal(lines.filter((l) => !l.hidden && l.text.trim()).map(fromSegment)) }).catch(() => {})
    const offSeg = window.yogurt.transcript.onSegment((s) => {
      if (s.meetingId !== id || s.hidden || !s.text.trim()) return
      setFinal((cur) => [...cur, fromSegment(s)].slice(-KEEP))
      setLive((cur) => ({ ...cur, [s.track]: undefined }))
    })
    const offPart = window.yogurt.transcript.onPartial((p) => {
      if (p.meetingId !== id) return
      setLive((cur) => ({ ...cur, [p.track]: p.text.trim() ? { track: p.track, startMs: p.startMs, text: p.text, speaker: p.track === 'me' ? 'me' : null, live: true } : undefined }))
    })
    return () => { on = false; offSeg(); offPart() }
  }, [id])

  const turns = [...final, ...(['me', 'them'] as const).map((t) => live[t]).filter((x): x is Turn => !!x).sort((a, b) => a.startMs - b.startMs)]
  useEffect(() => { const el = body.current; if (el) el.scrollTop = el.scrollHeight }, [turns.length, live.me?.text, live.them?.text])
  const toggle = () => { const next = !open; setOpen(next); try { localStorage.setItem('margin.liveTranscript', next ? 'open' : 'closed') } catch { /* private window */ } }

  return <section className="mg-live-transcript" data-open={open} aria-label="Live transcript" data-testid="margin-live-transcript">
    <header>
      <span className="mg-live-bars mg-live-bars-small" aria-hidden="true"><span /><span /><span /></span>
      <span className="mg-live-heading">Live transcript</span>
      <button type="button" className="mg-live-link" onClick={onOpenFull}>Full transcript</button>
      <button type="button" className="mg-live-link" aria-expanded={open} onClick={toggle}>{open ? 'Hide' : 'Show'}</button>
    </header>
    {open && <div ref={body} className="mg-live-body" aria-live="polite">
      {!turns.length && <p className="mg-live-empty">Listening. Words show here as they're said.</p>}
      {turns.map((t, i) => <div key={`${t.track}-${t.startMs}-${t.live ? 'live' : i}`} className={`mg-turn ${t.track === 'them' ? 'mg-turn-them' : ''} ${t.live ? 'mg-turn-live' : ''}`}>
        <div><span className="mg-turn-who">{who(t)}</span><span className="mg-turn-time">{clock(t.startMs)}</span></div>
        <p className="mg-turn-text">{t.text}{t.live && <span className="mg-caret" aria-hidden="true" />}</p>
      </div>)}
    </div>}
  </section>
}
