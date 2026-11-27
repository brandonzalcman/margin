import { useState } from 'react'

// Margin's own strings are English for now (Yogurt's i18n tables cover Yogurt's strings only)
/** Margin: add a calendar from an .ics file, next to "Add a calendar by link". A snapshot: import it again to update. */
export function ImportIcsRow({ disabled, onImported }: { disabled?: boolean; onImported: () => void }) {
  const [state, setState] = useState<{ busy?: boolean; done?: string; error?: string }>({})
  async function pick() {
    setState({ busy: true })
    const r = await window.yogurt.calendar.importFile().catch(() => ({ ok: false as const, error: 'unreadable' as const }))
    if (r.ok) { setState({ done: r.name }); onImported(); return }
    setState(r.error === 'cancelled' ? {} : { error: r.error === 'not-calendar' ? "That file isn't a calendar (.ics)." : r.error === 'too-big' ? 'That calendar file is too big.' : "Margin couldn't read that file." })
  }
  return <div className="settings-calendar-add">
    <button type="button" data-testid="calendar-import-file" className="settings-row settings-disclosure" disabled={disabled || state.busy} onClick={() => void pick()}>
      <span className="settings-row-copy">
        <span className="settings-label">Import a calendar file (.ics)</span>
        <span className="settings-description block">
          {state.done ? `Added ${state.done}. Import it again to update it.` : "An exported calendar or a set of invites. It doesn't update by itself; a link does."}
        </span>
        {state.error && <span role="alert" className="settings-description block text-danger">{state.error}</span>}
      </span>
    </button>
  </div>
}
