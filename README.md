# Margin

A Granola-style meeting note taker for Mac and iPhone. Recording, transcription and notes all happen on your own
devices, and the two sync through your iCloud Drive.

| Path | What |
| --- | --- |
| `apps/desktop` | The Mac/Windows/Linux app: a fork of [Yogurt](https://github.com/FrigadeHQ/yogurt) (MIT), kept as a git subtree |
| `apps/web` | The website: the landing page and its product clips (Vite, React, Remotion) |
| `apps/ios` | The iPhone app (SwiftUI, SwiftData, iOS 26+), with `MarginKit` holding the sync format |
| `packages/sync-fixtures` | Example sync files that both the desktop and iOS tests decode |
| `docs/icloud-sync.md` | How the iPhone and Mac sync through iCloud Drive |
| `docs/hybrid-meetings.md` | How voices in the room are told apart from people on the call |

## Keeping close to Yogurt

Margin changes Yogurt as little as possible. New desktop code goes in `apps/desktop/app/src/main/margin/`, plus one
hunk in `src/main/index.ts`, three exported validators in `companion/handlers.ts`, and a `template` input on
`notes/enhance.ts` (passed through `notes/index.ts`). To pull upstream:

```bash
git subtree pull --prefix apps/desktop yogurt-upstream main --squash
```

## Desktop

```bash
cd apps/desktop && pnpm install && pnpm dev
```

```bash
cd apps/desktop/app && npx vitest run test/marginIcloud.test.ts
```

iCloud sync turns on by itself once `~/Library/Mobile Documents/iCloud~app~margin/Documents` exists, which happens
after the iPhone app has run with iCloud on. Set `MARGIN_ICLOUD=0` to turn it off.

## iPhone

Open `apps/ios/Margin.xcodeproj`. For iCloud sync, set your development team on the Margin target and add the
`iCloud.app.margin` container under Signing & Capabilities → iCloud (iCloud Documents). Without a team, the app runs
with sync off.

```bash
cd apps/ios/MarginKit && swift test
```

On-device transcription (SpeechAnalyzer) needs a real device. In the simulator, a recording is marked "Needs the
Mac", and the Mac transcribes it with whisper once it syncs. Notes and Ask (Foundation Models) need Apple Intelligence.

What the iPhone app does:

- **Note types:** Meeting, Client call, Site walk, 1:1, Incident debrief, Standup and Interview, plus the voice notes
  Brain dump, Journal and Project note. Tap Record for a meeting, or hold it to pick a type. The notes prompt is ported
  from Yogurt (`MarginKit/Prompts.swift`). A template is added on top of it as an instruction, the way Yogurt's
  "rewrite with an instruction" works. Changing a note's type and tapping Rewrite notes writes it again.
- **Ask:** questions across every note, answered on the iPhone with numbered sources, using Yogurt's Ask prompt and
  BM25 retrieval (`MarginKit/Ask.swift`). Without Apple Intelligence, it shows the parts of your notes that match.
- **Retention:** recordings can be deleted once the Mac has them, once transcribed, after 30 days, or never. Audio
  the Mac still needs is never deleted.
- **Quick start:** "Start Recording" and "Record Voice Note" App Shortcuts (Siri, Spotlight, the Action Button), a
  Control Center / Lock Screen control, and a Live Activity with Pause, Resume and Stop on the Lock Screen and in the
  Dynamic Island.

`scripts/gen_project.py` rewrites the Xcode project. Source folders are synchronized groups, so a new Swift file
doesn't need it.

## Licence

Margin is open source under the [MIT licence](LICENSE). `apps/desktop` is a fork of Yogurt, © Frigade, also MIT;
its own licence and third-party notices are in `apps/desktop/LICENSE` and `apps/desktop/THIRD_PARTY_NOTICES.md`.
