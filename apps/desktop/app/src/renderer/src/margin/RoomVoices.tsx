import { useEffect, useRef, useState } from 'react'
import type { MarginRoomVoice } from '../../../shared/types'

const api = () => window.yogurt.margin?.voices
const share = (v: MarginRoomVoice, all: MarginRoomVoice[]) => {
  const total = all.reduce((n, x) => n + x.seconds, 0)
  return total ? Math.max(1, Math.round((v.seconds / total) * 100)) : 0
}

/**
 * Margin, hybrid meetings: the voices the mic heard in the room, under the note's title. Each is a chip: You, people
 * already known, people matched from Teams, and Person 1, Person 2… for the rest. Clicking one names it (its lines take
 * the name, and the voice is known next time) or says "This is me". Shown only when the mic heard more than one voice.
 */
export function RoomVoices({ meetingId }: { meetingId: string }) {
  const [voices, setVoices] = useState<MarginRoomVoice[]>([])
  const [open, setOpen] = useState<number | null>(null)
  const [name, setName] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const v = api(); if (!v) return
    let on = true
    const load = () => void v.list(meetingId).then((x) => { if (on) setVoices(x) }).catch(() => {})
    load()
    const off = v.onChange((id) => { if (id === meetingId) load() })
    return () => { on = false; off() }
  }, [meetingId])
  useEffect(() => { if (open !== null) input.current?.focus() }, [open])
  if (!api() || voices.length < 2) return null
  const close = () => { setOpen(null); setName('') }
  const rename = async (speaker: number) => {
    const n = name.trim(); close()
    if (n) { const next = await api()!.rename(meetingId, speaker, n); if (next) setVoices(next) }
  }
  const markMe = async (speaker: number) => { close(); const next = await api()!.markMe(meetingId, speaker); if (next) setVoices(next) }
  const guessedMe = voices.find((v) => v.me)?.via === 'loudest'
  return <div className="mg-voices" data-testid="margin-room-voices">
    <span className="mg-voices-heading" title="Voices told apart on this Mac's mic. People on Teams are named by Teams.">In the room</span>
    {voices.map((v) => <span key={v.speaker} className="mg-voice-wrap">
      <button type="button" className={`mg-voice ${v.me ? 'mg-voice-me' : ''} ${v.via === 'room' ? 'mg-voice-unknown' : ''}`} aria-expanded={open === v.speaker}
        title={v.via === 'teams' ? 'Matched from Teams' : v.via === 'loudest' ? 'The voice nearest your Mac. Not you? Pick yours and choose This is me.' : v.via === 'voiceprint' ? 'Recognised from an earlier meeting' : 'Name this voice'}
        onClick={() => { setName(v.me || v.via === 'room' ? '' : v.label); setOpen(open === v.speaker ? null : v.speaker) }}>
        <span>{v.me ? (guessedMe ? 'You?' : 'You') : v.label}</span>
        <span className="mg-voice-share">{share(v, voices)}%</span>
      </button>
      {open === v.speaker && <span className="mg-voice-pop" role="dialog" aria-label={`Name ${v.me ? 'your voice' : v.label}`}>
        <input ref={input} className="mg-tag-input" value={name} placeholder="Who is this?" maxLength={80} aria-label="Name"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void rename(v.speaker) } if (e.key === 'Escape') close() }} />
        <span className="mg-voice-actions">
          <button type="button" onClick={() => void rename(v.speaker)} disabled={!name.trim()}>Save name</button>
          {!v.me && <button type="button" onClick={() => void markMe(v.speaker)}>This is me</button>}
          <button type="button" onClick={close}>Cancel</button>
        </span>
      </span>}
    </span>)}
  </div>
}
