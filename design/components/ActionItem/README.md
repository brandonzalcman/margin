# ActionItem

A checkable action pulled from a note, with owner, due date and agent status.

- Status chip: **Open** (outline, ink-muted), **In PR** (ink outline; an agent is working on it and a PR exists), **Done** (positive). Status words come from the agent loop, not typed by hand.
- Owner can be a person or "Claude Code". Meta line uses `ink-muted`.
- Done rows strike through and go `ink-muted`.
- Classes: `mg-action`, `mg-action-done`, `mg-chip`, `mg-chip-pr`, `mg-chip-done`. The whole row is the label for the checkbox.
