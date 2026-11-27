<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.png">
    <img src="docs/assets/logo-light.png" width="300" alt="Margin">
  </picture>
</p>

<p align="center"><strong>Meeting notes, written on your Mac.</strong><br>
Margin listens to the call while you jot down what matters. When it ends, it fills in the rest of the note and lists who is doing what.
The audio, the transcript and the note never leave your devices.</p>

<p align="center">
  <a href="https://github.com/brandonzalcman/margin-releases/releases/latest/download/Margin-mac-arm64.dmg"><img alt="Download for Mac" src="https://img.shields.io/badge/Download_for_Mac-0F1115?style=for-the-badge&logo=apple&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://github.com/brandonzalcman/margin-releases/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/brandonzalcman/margin-releases?label=release&color=F97316"></a>
  <img alt="macOS 14.4 or later, Apple silicon" src="https://img.shields.io/badge/macOS-14.4%2B_·_Apple_silicon-0F1115">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-0F1115"></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/note-dark.png">
    <img src="docs/assets/note-light.png" width="920" alt="A board review in Margin: the summary in grey under headings, tags #board and #client-northwind, the people in the room (You, Maya Lindqvist and Person 2), and a sidebar of tags.">
  </picture>
</p>

## Why Margin

Most meeting note takers send your calls to someone else's servers, and many join the call as a bot. Margin does neither.
It records your Mac's microphone and the call's audio, and does all the transcribing and writing on your own chip.
There's no Margin account and no Margin server: the app goes online only to download its speech and language models.

It's built on [Yogurt](https://github.com/FrigadeHQ/yogurt), an open-source meeting recorder, and adds what a working
week of client calls, site walks and hybrid meetings needs.

## What it does

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Notes that keep your words</h3>
      Type rough notes during the call. Afterwards Margin writes the summary around them: your words in ink, Margin's in
      grey, so you always know which is which.
    </td>
    <td width="50%" valign="top">
      <h3>Everyone in a hybrid meeting</h3>
      People on Teams, Zoom or Meet keep the names the call shows. The voices in the room are told apart on the Mac:
      name one once and Margin knows it next time.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Dictation in any app</h3>
      Hold <kbd>Right Option</kbd>, say what you want to write, and let go. Margin types it where your cursor is,
      spells your names and jargon the way your notes do, drops the ums, and leaves your clipboard alone.
    </td>
    <td valign="top">
      <h3>Action items you approve</h3>
      Margin lists what needs doing, who said they'd do it, and the words they said it in. Nothing counts until you
      approve it.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Tags and calendars</h3>
      Tag a note <code>#client-northwind</code> and every meeting with that client is on one page. Import an
      <code>.ics</code> file and each note is named after its meeting and who was in it.
    </td>
    <td valign="top">
      <h3>Your AI apps, over MCP</h3>
      Claude Code and other MCP apps can read your meetings and approved actions, and mark them done. It's off until
      you turn it on in Settings, and it only listens on your Mac.
    </td>
  </tr>
</table>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/transcript-dark.png">
    <img src="docs/assets/transcript-light.png" width="920" alt="The transcript of the board review: Sam Okafor and Lee Chen from Teams on the left with their names, the room on the right.">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/home-dark.png">
    <img src="docs/assets/home-light.png" width="920" alt="The meetings list grouped by day, with tags in the sidebar and the day's agenda on the right.">
  </picture>
</p>

## Private by design

| | Where it happens |
| --- | --- |
| **Recording** | Your Mac's microphone and the call's audio, captured on the Mac. No bot joins the call. |
| **Transcript** | Apple's on-device speech recognition on macOS 26; Whisper, running on your Mac, on earlier versions. |
| **Notes and actions** | A local language model on your Mac's own chip. |
| **Voices** | The voiceprints used to tell people apart are kept in Margin's database on your Mac. |
| **iPhone sync** | Through Margin's folder in your own iCloud Drive. There's no Margin server in between. |

## Install

1. Download [**Margin-mac-arm64.dmg**](https://github.com/brandonzalcman/margin-releases/releases/latest/download/Margin-mac-arm64.dmg). It's signed and notarized by Apple.
2. Open it and drag Margin to Applications.
3. The first time it runs, Margin asks for the microphone and for system audio recording, which is how it hears the call.
   Dictation also needs Accessibility, so it can type into other apps.

Margin needs a Mac with Apple silicon and macOS 14.4 or later. Builds are for the Mac only for now; the iPhone app
builds from source (below), and isn't on the App Store yet.

## Build from source

| Path | What |
| --- | --- |
| [`apps/desktop`](apps/desktop) | The Mac app: a fork of [Yogurt](https://github.com/FrigadeHQ/yogurt) (MIT), kept as a git subtree |
| [`apps/ios`](apps/ios) | The iPhone app (SwiftUI, SwiftData, iOS 26+), with `MarginKit` holding the sync format |
| [`apps/web`](apps/web) | The website: the landing page and its product clips (Vite, React, Remotion) |
| [`design`](design) | The design system: colours, type, the mark, and the components both apps share |
| [`packages/sync-fixtures`](packages/sync-fixtures) | Example sync files that both the desktop and iOS tests decode |
| [`docs`](docs) | How [iCloud sync](docs/icloud-sync.md), [hybrid meetings](docs/hybrid-meetings.md) and the [agent loop](docs/agent-loop.md) work |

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
