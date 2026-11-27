# Margin's website

The landing page: a static site (Vite + React) with the product clips made in [Remotion](https://www.remotion.dev)
and played in the page with the Remotion Player. Colours, type and the mark come from the design system in
[`design/`](../../design) (`tokens.css` is imported directly; Manrope is served from `public/fonts`, so the page asks
no other site for anything).

```bash
cd apps/web
pnpm install
pnpm dev          # http://localhost:5173
pnpm build        # static files in dist/
pnpm studio       # Remotion Studio: each clip, wide and tall, to preview or render to video
```

`?at=9.5` on the page holds every clip still at that second, for checking a moment by eye.

## The clips

`src/clips/` has one composition per clip: `MeetingNotes` (the hero), `RoomVoices`, `Dictation` and `Sync`. Each lays
itself out wide (960×640, desktop) or tall (540×760, phones) from `useVideoConfig()`. Everything moves from
`useCurrentFrame()`, and colours are the design system's CSS variables, so the clips follow the page's light or dark
theme. Orange (`signal`) appears only while something is listening.

On the page (`src/Clip.tsx`) a clip plays while it's on screen and pauses when it isn't, and has a Pause button. With
"Reduce motion" on, it shows a still of the finished note and plays only when asked. The words a clip shows are
described for screen readers in a caption.

## The Download button

It points at `VITE_DOWNLOAD_URL` when that's set at build time, otherwise at the latest release of the public
releases repo (`src/config.ts`):

```
https://github.com/brandonzalcman/margin-releases/releases/latest/download/Margin-mac-arm64.dmg
```

That link always gives the newest `.dmg`, and the source repo stays private. The release workflow
(`.github/workflows/margin-release.yml`) is what publishes there.

## Hosting

Any static host works: build command `pnpm build`, root directory `apps/web`, output `dist`. Vercel and Cloudflare
Pages can both build from a private GitHub repo on their free plans. (GitHub Pages from a private repo needs a paid
GitHub plan.)

## Licences

Remotion is free for individuals and companies of up to three people; larger companies need a
[company licence](https://www.remotion.dev/license). Manrope is under the SIL Open Font License (`public/fonts/OFL.txt`).
