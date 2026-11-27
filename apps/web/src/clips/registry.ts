// Every clip with its length. Each one lays out wide (the page on a desktop) or tall (a phone); the Player and the
// Studio pick the size, and the clip reads it from useVideoConfig().
import type { ComponentType } from 'react'
import { Dictation } from './Dictation'
import { MeetingNotes } from './MeetingNotes'
import { RoomVoices } from './RoomVoices'
import { Sync } from './Sync'

export const FPS = 30
export const WIDE = { width: 960, height: 640 }
export const TALL = { width: 540, height: 760 }

export type ClipId = 'MeetingNotes' | 'RoomVoices' | 'Dictation' | 'Sync'

export const CLIPS: Record<ClipId, { component: ComponentType; seconds: number; /** the frame a reduced-motion still shows */ still: number }> = {
  MeetingNotes: { component: MeetingNotes, seconds: 14, still: 12.5 },
  RoomVoices: { component: RoomVoices, seconds: 10, still: 9 },
  Dictation: { component: Dictation, seconds: 10, still: 8.5 },
  Sync: { component: Sync, seconds: 10, still: 9 },
}
