# iCloud sync (local-only mode)

Margin syncs notes between the iPhone app and the Mac (the Yogurt-based Electron app) through **files in Margin's
iCloud Drive folder**. No Margin server is involved, and the data stays in the user's own iCloud.

The Electron app can't use CloudKit or SwiftData sync, because those only work in signed native Apple apps. It can read
and write the container's folder on the Mac, though, so files are the one channel both apps can share.

## Container

| | |
| --- | --- |
| iCloud container | `iCloud.app.margin` |
| iOS path | `FileManager.url(forUbiquityContainerIdentifier: "iCloud.app.margin")/Documents` |
| Mac path | `~/Library/Mobile Documents/iCloud~app~margin/Documents` (override: `MARGIN_ICLOUD_DIR`) |
| Visible in Finder | Yes: `NSUbiquitousContainerIsDocumentScopePublic = YES` shows it as **Margin** in iCloud Drive, so it syncs to every Mac on the account even before the iOS app is installed there |

## Rule: one writer per file

iCloud handles concurrent writes to the same file badly: it creates conflict versions. So every file has exactly one
writer:

```
Documents/
  desktop/                         written only by the Mac
    manifest.json                  { format: 1, epoch, cursor, at }
    records/<entity>/<id>.json     one Change: { entity, id, record } or { entity, id, deleted: true }
    acks/<deviceId>.json           { lastOp, at }   the last op file this Mac applied for that phone
  phones/<deviceId>/               written only by that phone
    device.json                    { id, name, platform: "ios", createdAt }
    ops/<ms13>-<uuid>.json         one Op (see below); names sort by time
    recordings/<meetingId>/
      audio.wav                    16 kHz, mono, 16-bit PCM WAV
      draft.json                   PhoneDraft: { myNotes, transcript: [{ startMs, endMs, text }], summary? }
      meeting.json                 UploadMeeting, written LAST (its presence means the folder is complete)
```

`<id>` in a record file name is `encodeURIComponent(id)` (people records are keyed by email).

## Record and op shapes

These are Yogurt's companion protocol shapes, unchanged
(`apps/desktop/app/src/main/companion/records.ts`, `handlers.ts`):

- **Entities:** `meeting`, `notes`, `segments`, `folder`, `folderMembers`, `people`.
- `notes.mineHash` is the SHA-256 hex of the NFC-normalised "My notes" text. A phone's `setMine` op sends it back as
  `baseHash`. If the Mac's text changed since, the Mac keeps both, putting the phone's text under a
  `## From your iPhone` heading.
- **Op:** `{ kind: setMine | rename | addToFolder | removeFromFolder | trash | restore, meetingId, folderId?, text?, title?, baseHash? }`

**Margin additions (note types):**

- An upload's `meeting.json` can carry `template: { id, name, instruction }`. Yogurt's validator ignores the field.
- An op `{ kind: "setTemplate", meetingId, template? }` changes a note's type, and leaving `template` out clears it.
  The Mac handles this op itself in `app/src/main/margin/icloudSync.ts`; it never reaches Yogurt's `applyOp`.
- The Mac keeps each meeting's type in its own `margin_meeting_templates` table. Each time it writes that meeting's
  notes, Yogurt's notes prompt gets the instruction as a standing `template` input, placed before any one-off rewrite
  note. A type change runs Yogurt's "Write again", and the new notes sync back to the phone.

Example files are in `packages/sync-fixtures/`. The desktop and Swift tests both read them.

## Flow

**Mac → phone.** After each change (and every 10 s), the Mac reads Yogurt's `companion_changes` log after its saved
cursor and rewrites the affected record files. If the log's `epoch` changes (a new or restored database), it republishes
everything, and the phone sees the new epoch in `manifest.json` and re-reads all records.

**Phone → Mac.** The Mac scans `phones/*/` and handles each phone in two steps:

1. **Recordings.** For each recording that has a `meeting.json` and isn't in the Mac's store yet, the Mac copies
   `audio.wav` to a temp file (the phone's file is never moved) and calls `importPhoneRecording`. That transcribes it
   with whisper and writes notes. The phone's draft is shown until then.
2. **Ops.** Ops newer than the phone's ack are applied in file-name order. `gone` and `bad-op` are skipped. `recording`
   and `busy` stop that phone's queue until the next pass. After each pass the Mac writes `acks/<deviceId>.json`.

The phone deletes its own op files once they're acked. It deletes a recording's folder once a `meeting` record with
that id shows up in `desktop/records`.

## What syncs

Every note syncs in local-only mode, because it all stays in the user's own iCloud. Personal notes kept on the phone
live in SwiftData, and they sync as ordinary meetings unless "Keep on this iPhone" is set on the note.

## Limits

- iCloud can be slow (seconds to minutes) and evicts files to placeholders on the Mac. Reading a placeholder downloads
  it, so a pass may see a recording late. That's fine, because each pass is idempotent.
- The container needs a paid Apple Developer team with the iCloud capability. Until then, the iOS app runs with sync
  off.
