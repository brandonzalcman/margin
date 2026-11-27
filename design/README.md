# Margin — design system

Margin is a private note-taker for meetings, phone calls and your own voice notes. You jot rough notes, Margin fills in the margin from the transcript, and the result can be handed to Claude Code as a brief. The brand is quiet, exact and calm: a tool you trust with client calls, not a toy.

This system covers the iOS app (Swift / SwiftUI), the desktop app (Electron, a fork of Yogurt) and any web surfaces. Native apps take the tokens and rules below; the CSS in `components/bundle.css` is the reference implementation for desktop and web.

## The one rule: two inks

Every note has two voices. **Your words are `ink`. The AI's words are `ink-ai`.** Same font, same size, same weight; only the colour changes. Never mix them in one line, never bold the AI's text, and never use `ink-ai` for anything that isn't AI-written (metadata uses `ink-muted`). When the user edits an AI line, it becomes theirs and turns `ink`.

## Logo

The mark (D1, "voice to lines"): three sound bars in `signal` orange becoming three lines of text. The lines get shorter top to bottom and the last one is `ink-ai` grey, the AI's line.

- **Geometry:** 100-unit tile, `radius-icon` (22.4). Stroke 6, round caps. Bars at x 22 / 32 / 42, heights 14 / 28 / 14 centred on y 50. Lines start x 54, at y 36 / 50 / 64, ending x 78 / 74 / 68. Every end aligns to the 14-unit grid.
- **Variants** (Logos group): `margin-icon-dark` (default), `margin-icon-light` (iOS light/tinted contexts), `margin-icon-signal` (marketing only), `margin-icon-small` (29 px and below: two heavier lines), `margin-glyph-mono` (menu bar, Lock Screen widget, one colour).
- **Wordmark:** "margin", lowercase, Manrope ExtraBold (800), letter-spacing -0.045em, in `ink`. The dot on the i is replaced by a `signal` pill (width 0.16 em, height 0.25 em, fully rounded). Outline it to paths before shipping; the SVG for it is still to be made.
- **Lockup:** icon at 1.1× the wordmark's cap height, gap 0.3 em. Stacked lockup centres the wordmark under the icon.
- **Clear space:** one bar-width (6 units of the tile) on every side, scaled.
- **Don't:** recolour the bars anything but `signal` (or white on the signal tile), add a shadow or gradient, rotate, outline the tile, or put the full mark below 29 px.

## Colour

Neutral-first. Orange is rare and always means **live audio**: the mark, the record button, the recording pill, the live timer. If it isn't listening, it isn't orange.

- Grounds: `surface` (canvas), `surface-raised` (cards, sidebar, transcript), `line` (hairlines).
- Text: `ink` (yours), `ink-ai` (AI), `ink-muted` (metadata). All pass 4.5:1 on both grounds in both themes.
- `signal` is a fill only. Text on it is `on-signal` (near-black), never white. Orange text on a ground uses `signal-text`.
- `positive` for done/synced/merged, `critical` for errors only.
- Dark theme is first-class: test every screen in both.

## Type

- **Display:** Manrope (Google Fonts, hosted) for the wordmark, note titles and section headings: `wordmark`, `title-1`, `title-2`.
- **UI:** the system font. On iOS/macOS that's SF Pro; elsewhere Inter. Note body is `note` (17/26), matching iOS Body so Dynamic Type scales it.
- **Mono:** SF Mono for timestamps.
- Sentence case everywhere. Uppercase only in `label` chips.

## Iconography

SF Symbols on iOS and macOS (regular weight, matched to text size). On desktop/web use Lucide at 1.75 stroke, 20 px in toolbars. Never emoji in UI. The only custom icon is the mark itself.

## Voice

Short, plain and specific. Name the thing: "Summary ready", "Sent to Claude Code", "Call ended, 23 min". No exclamation marks, no "magic", no "AI-powered". Say where data went when it leaves the device ("Sent to Claude Code").

## Spacing, radius, elevation

4-px base: `space-1` to `space-12`. Radii: `radius-sm` chips, `radius-md` controls, `radius-lg` cards and sheets, `radius-pill` for the recording pill. One shadow, `shadow-sheet`, for floating sheets and the desktop recording widget; everything else is flat with `line` borders.

## Components

CSS reference in `components/bundle.css` (class prefix `mg-`), namespace `Margin`, no JS. Each has a preview and a README:

- **Button:** primary (ink), secondary (outline), record (signal).
- **RecordingPill:** the live indicator with animated bars and timer.
- **NoteLine:** a line of note text in your ink or the AI's.
- **ActionItem:** a checkable action with owner, due date and agent status (Open, In PR, Done).
- **TranscriptTurn:** one turn of a call transcript, Me vs Them.

## SwiftUI mapping (iOS)

Define `Color` assets named after the tokens with light/dark appearances (`Color("ink")`, `Color("inkAI")`, `Color("signal")`…). Map type: `note` → `.body`, `title-1` → `.custom("Manrope-ExtraBold", size: 34, relativeTo: .largeTitle)`, `caption` → `.footnote`, `timestamp` → `.caption.monospacedDigit()`. Use the Live Activity and Dynamic Island in `signal` for an active recording. Respect Reduce Motion: the pill's bars stop animating and show static heights.

## Questions to ask before building a screen

- Is this content the user's or the AI's? (Decides `ink` vs `ink-ai`.)
- Is anything listening right now? (The only reason to use orange.)
- Which AI processed it: on-device, or a model you brought yourself? Show it in the note's metadata.
