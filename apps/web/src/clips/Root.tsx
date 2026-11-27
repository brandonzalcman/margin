// Remotion Studio (pnpm studio): each clip, wide and tall, to preview, tweak, or render to video.
import { loadFont } from '@remotion/fonts'
import { Composition, Folder, staticFile } from 'remotion'
import '../../../../design/tokens.css'
import { Dictation } from './Dictation'
import { MeetingNotes } from './MeetingNotes'
import { RoomVoices } from './RoomVoices'
import { Sync } from './Sync'

loadFont({ family: 'Manrope', url: staticFile('fonts/Manrope.ttf'), weight: '200 800' })

export const Root = () => (
  <>
    <Folder name="Wide">
      <Composition id="MeetingNotes" component={MeetingNotes} durationInFrames={420} fps={30} width={960} height={640} />
      <Composition id="RoomVoices" component={RoomVoices} durationInFrames={300} fps={30} width={960} height={640} />
      <Composition id="Dictation" component={Dictation} durationInFrames={300} fps={30} width={960} height={640} />
      <Composition id="Sync" component={Sync} durationInFrames={300} fps={30} width={960} height={640} />
    </Folder>
    <Folder name="Tall">
      <Composition id="MeetingNotesTall" component={MeetingNotes} durationInFrames={420} fps={30} width={540} height={760} />
      <Composition id="RoomVoicesTall" component={RoomVoices} durationInFrames={300} fps={30} width={540} height={760} />
      <Composition id="DictationTall" component={Dictation} durationInFrames={300} fps={30} width={540} height={760} />
      <Composition id="SyncTall" component={Sync} durationInFrames={300} fps={30} width={540} height={760} />
    </Folder>
  </>
)
