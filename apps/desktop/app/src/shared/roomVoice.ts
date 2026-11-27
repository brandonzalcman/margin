// Margin: hybrid meetings. A mic line said by someone else in the room carries their name in `speaker` ("Person 1",
// "Priya"), set after the meeting by main/margin/voices.ts. Your own mic lines keep 'me'.
import { AUDIO_SPEAKER } from './audioUpload'

/** the name of the person in the room who said a mic line; null when it's yours (or not a mic line) */
export const roomSpeaker = (s: { track: string; speaker?: string | null }): string | null =>
  s.track === 'me' && s.speaker && s.speaker !== 'me' && s.speaker !== AUDIO_SPEAKER ? s.speaker : null
