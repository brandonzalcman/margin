import { useEffect, useState } from 'react'
import type { MarginDictation } from '../../../shared/types'

const KEYS: Array<[MarginDictation['key'], string]> = [['right-option', 'Right Option (⌥)'], ['right-command', 'Right Command (⌘)'], ['right-control', 'Right Control (⌃)'], ['fn', 'Fn (🌐)']]

/**
 * Margin: dictation in any app. Hold the key, speak, let go: the words are typed where the cursor is (Outlook, Mail,
 * anywhere). The pill shows while it listens; filler words can be tidied out.
 */
export function DictationSettings() {
  const [d, setD] = useState<MarginDictation | null>(null)
  useEffect(() => { void window.yogurt.margin?.dictation.get().then(setD).catch(() => {}) }, [])
  if (!d?.available) return null
  const save = async (v: Partial<Omit<MarginDictation, 'available'>>) => setD(await window.yogurt.margin.dictation.set(v))
  const keyName = KEYS.find(([k]) => k === d.key)?.[1] ?? 'Right Option'
  return <>
    <h2 className="settings-section-heading">Dictation</h2>
    <div className="settings-group" data-testid="margin-dictation">
      <div className="settings-row">
        <div className="settings-row-copy">
          <p className="settings-label">Dictate in any app</p>
          <p className="settings-description">Hold {keyName}, speak, then let go. Your words are typed where the cursor is, in Outlook or anywhere else. Speech stays on this Mac.</p>
        </div>
        <button role="switch" aria-checked={d.on} aria-label="Dictate in any app" className="settings-toggle" onClick={() => void save({ on: !d.on })}><span className="settings-toggle-knob" /></button>
      </div>
      {d.on && <>
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">Hold to talk</p>
            <p className="settings-description">Typing with the key (like ⌥e for é) still works: pressing another key while it's held doesn't start dictation.</p>
          </div>
          <select aria-label="Hold to talk key" className="settings-select" value={d.key} onChange={(e) => void save({ key: e.target.value as MarginDictation['key'] })}>
            {KEYS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">Tidy what I say</p>
            <p className="settings-description">Takes out "um", "uh" and repeated words, and fixes spacing. Your names and jargon are always spelled your way.</p>
          </div>
          <button role="switch" aria-checked={d.tidy} aria-label="Tidy what I say" className="settings-toggle" onClick={() => void save({ tidy: !d.tidy })}><span className="settings-toggle-knob" /></button>
        </div>
      </>}
    </div>
  </>
}
