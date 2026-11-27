# Hybrid meetings (Mac)

Some people are in the room, some are on Teams. Join the Teams call on your Mac as well as sitting in the room.

- **People on Teams** come through the call's audio on the Mac. They are named the way Yogurt always named them: Margin reads who Teams shows speaking.
- **People in the room** are all on the Mac's mic. After the meeting, and before its notes are written, Margin works out which voice said each mic line. You are "You". People it knows from earlier meetings get their names, and everyone else is Person 1, Person 2… in the order they first spoke. There's no cap on how many voices.

## Naming people

The note shows the voices under its title ("In the room"). Click one to:

- **Save name**: its lines take the name, and the voice is recognised in later meetings. If one person shows as two voices, give both the same name and they become one.
- **This is me**: before Margin knows your voice, it takes the loudest voice (the one nearest the Mac) to be you, shown as "You?". Fix it once and it's remembered.

Your voice is also learned on its own from ordinary calls, where the mic hears only you.

Unedited notes are written again with the new names.

## How it works

- `apps/desktop/app/src/main/margin/voicesCore.ts`: sherpa-onnx (pyannote segmentation and WeSpeaker ResNet34 voiceprints), with the number of voices left open. It runs in a utility process (`voicesWorker.ts`), at about a fifteenth of the meeting's length.
- `voiceLabels.ts` turns the voices into labels:
  - joins one voice the model split in two (voiceprints ≥ 0.88 alike; it errs on keeping voices apart);
  - folds a voice with no lines into the voice it sounds most like;
  - then matches you, known people (≥ 0.82) and Teams' "speaking" readings (for a remote voice heard through room speakers; a room Teams device that "speaks" for several voices names nobody).
- `voices.ts` stores the voiceprints (`margin_voices`) and each meeting's voices (`margin_meeting_voices`), in Margin's own database on this Mac. They never leave it.
- The models (about 33 MB) are downloaded the first time, checked by hash, into the models folder under `voices/`.
- The notes wait for the voices for about a tenth of the meeting's length, up to 6 minutes. A longer meeting's notes are written first and written again when the voices are in.

Settings: `marginRoomVoices: false` in settings.json turns it off.

Tested with synthetic voices: a seven-person boardroom came out as seven voices, every line right, and one voice speaking three ways stayed one. Real rooms (distance, crosstalk) still need checking on a real meeting.
