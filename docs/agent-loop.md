# Notes to agents: the action-item loop

The flow is **meeting → action items → you approve → an agent works them → status back on the note.** It replaces
copying from Granola into Claude Code by hand.

## 1. Find

When Yogurt finishes writing a meeting's notes, Margin asks the same local notes model to list what needs doing. Each
item gets:

- a **type** (bug, feature, question, decision or task),
- a title and detail,
- an owner, if someone said they'd do it,
- a priority,
- the **quote** it rests on, with the time it was said.

The quote is checked against the transcript, and a quote the model made up is dropped. The job runs in Yogurt's model
queue as a background job, so it never runs while recording and never ahead of the notes themselves.

The meeting's note type (Client call, Site walk, …) is part of the prompt. When the notes are written again, the
untouched proposals are replaced, and anything already acted on stays as it is.

Code: `apps/desktop/app/src/main/margin/actions.ts`, stored in the `margin_actions` table.

## 2. Approve

Everything found starts as **proposed**. Agents never see proposals as work. There are two ways to decide:

- **iPhone:** the Actions button (with a badge) shows proposals across all notes, and each note lists its own. You can
  Approve, Dismiss or Edit (title, priority, repo). Decisions sync to the Mac as `setAction` ops through iCloud, and
  the Mac publishes each meeting's actions in `desktop/margin/actions/<meeting id>.json`.
- **Claude Code:** `review_actions` shows the proposals, labelled as not approved, and `approve_actions` records your
  decision. Its description tells the agent to call it only when you've said which ones to approve, and it's marked
  destructive, so Claude Code asks you before it runs.

## 3. Hand off (MCP)

These tools are added to Yogurt's MCP server, through `createMcp`'s `extra`:

| Tool | Does | Needs "Let AI apps make changes" |
| --- | --- | --- |
| `list_actions` | Approved and in-progress work, with the meeting, quote, priority, repo and PR | no |
| `get_brief` | A Markdown brief for one meeting: its approved actions with evidence, how to report progress, then the notes. Suggests `briefs/<date>-<meeting>.md` | no |
| `review_actions` | Proposals waiting for you, clearly labelled as not approved | no |
| `mark_action` | `in_progress`, `in_pr` (with an https `pr_url`), `done`, `blocked` (with a note). Only on approved actions | yes |
| `propose_action` | Adds something the work turned up, as a proposal for you | yes |
| `approve_actions` | Your decision, when you've said it in the conversation | yes |

### Connect Claude Code

1. In Margin (the desktop app), open **Settings → AI apps**. Turn on access, and turn on **Let AI apps make changes**
   (needed for `mark_action`).
2. Copy the helper command it shows and add it to Claude Code:

```bash
claude mcp add margin -- "<helper command from Settings>"
```

3. In a repo, ask something like: *"Pull the open actions from Tuesday's Acme call, save the brief, and work them. Mark
   each one as you go."*

## 4. Close the loop

`mark_action` updates the action on the Mac, and it syncs to the iPhone. There, the action shows **In PR** with a link
to the pull request, then **Done**. Under Actions, **In progress** lists everything agents are working on.

## Not yet

- A review panel in the desktop app. For now you review on the iPhone or in Claude Code.
- Opening GitHub issues straight from an action.
- "Since the last call": showing a client's past actions on their next meeting.
