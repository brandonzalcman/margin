# TranscriptTurn

One turn of a transcript. Calls through the in-app dialer are two-channel, so speakers are exactly **Me** and **Them**; in-person meetings use diarized names.

- "Me" label in `ink`, the other party in `ink-muted`; transcript text is always `ink` (it's what was said, not AI writing).
- Timestamp in mono under the speaker.
- The turn being spoken now gets `mg-turn-live` (signal-soft ground).
- Classes: `mg-turn`, `mg-turn-them`, `mg-turn-live`.
