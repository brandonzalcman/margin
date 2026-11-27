# RecordingPill

The live indicator shown whenever Margin is listening: the mark's three bars, animated, plus a state word and a mono timer.

- States: Recording (signal-soft ground, signal bars, signal-text label) and Paused (surface-raised, ink-muted, bars still).
- Always visible while recording: top of the note on iOS, plus the Live Activity and Dynamic Island; the floating widget on desktop.
- Reduce Motion: bars stop and keep their resting heights (8 / 16 / 8).
- Classes: `mg-pill`, `mg-pill-paused`, `mg-pill-bars`, `mg-pill-time`. Give it `role="status"`.
