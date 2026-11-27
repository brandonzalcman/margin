# Button

Three kinds, 44 px tall: **primary** (ink fill) for the one thing a screen is for, **secondary** (outline) for everything else, and **record** (signal fill, on-signal text, leading dot) only for starting a recording or call.

- At most one primary and one record button per view.
- Verb first, sentence case: "Start recording", "Send to Claude Code".
- Classes: `mg-btn`, plus `mg-btn-primary` or `mg-btn-record`. In SwiftUI: `.buttonStyle(.borderedProminent)` tinted `ink` or `signal`.
- Focus ring uses `focus-ring` with a 2 px offset.
