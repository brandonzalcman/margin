import { useEffect, useRef, useState } from 'react'

const api = () => window.yogurt.margin?.tags

/** Margin: a note's tags as chips in its header, with a field to add one (suggesting tags already in use) */
export function TagChips({ meetingId }: { meetingId: string }) {
  const [tags, setTags] = useState<string[]>([])
  const [all, setAll] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const t = api(); if (!t) return
    let on = true
    const load = () => { void t.get(meetingId).then((x) => { if (on) setTags(x) }); void t.all().then((x) => { if (on) setAll(x.map((a) => a.tag)) }) }
    load()
    const off = t.onChange((id) => { if (id === meetingId) load() })
    return () => { on = false; off() }
  }, [meetingId])
  useEffect(() => { if (adding) input.current?.focus() }, [adding])
  if (!api()) return null
  const save = async (next: string[]) => setTags(await api()!.set(meetingId, next))
  const add = async () => {
    const v = text.trim()
    setText(''); setAdding(false)
    if (v) await save([...tags, ...v.split(/[,]+/)])
  }
  const suggestions = all.filter((a) => !tags.includes(a) && (!text || a.includes(text.toLowerCase().replace(/^#/, '')))).slice(0, 6)
  return <div className="mg-tags" data-testid="margin-tags">
    {tags.map((t) => <span key={t} className="mg-tag">
      <span>#{t}</span>
      <button type="button" aria-label={`Remove #${t}`} onClick={() => void save(tags.filter((x) => x !== t))}>×</button>
    </span>)}
    {adding ? <span className="mg-tag-add-wrap">
      <input ref={input} className="mg-tag-input" value={text} placeholder="tag" maxLength={40} aria-label="New tag"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add() } if (e.key === 'Escape') { setText(''); setAdding(false) } }}
        onBlur={() => void add()} />
      {suggestions.length > 0 && <span className="mg-tag-suggest">{suggestions.map((s) => <button key={s} type="button" onMouseDown={(e) => { e.preventDefault(); setText(''); setAdding(false); void save([...tags, s]) }}>#{s}</button>)}</span>}
    </span> : <button type="button" className="mg-tag mg-tag-new" onClick={() => setAdding(true)}>+ Tag</button>}
  </div>
}

/** Margin: the sidebar's tags, under folders; each opens its page */
export function TagsNav({ route, go }: { route: string; go: (r: string) => void }) {
  const [tags, setTags] = useState<Array<{ tag: string; count: number }>>([])
  useEffect(() => {
    const t = api(); if (!t) return
    const load = () => void t.all().then(setTags).catch(() => {})
    load()
    return t.onChange(load)
  }, [])
  if (!tags.length) return null
  return <nav className="mg-tags-nav" aria-label="Tags" data-testid="sidebar-tags">
    <div className="mg-tags-nav-heading">Tags</div>
    {tags.slice(0, 20).map(({ tag, count }) => <button key={tag} type="button" className="workspace-nav mg-tags-nav-item" data-sidebar="menu-button"
      aria-current={route === `/tag/${encodeURIComponent(tag)}` ? 'page' : undefined} onClick={() => go(`/tag/${encodeURIComponent(tag)}`)}>
      <span className="mg-tags-hash">#</span><span className="mg-tags-name">{tag}</span><span className="mg-tags-count">{count}</span>
    </button>)}
  </nav>
}

/** Margin: every note with a tag, newest first */
export function TagPage({ tag, open }: { tag: string; open: (id: string) => void }) {
  const [notes, setNotes] = useState<Array<{ id: string; title: string; startedAt: number }> | null>(null)
  useEffect(() => {
    const t = api(); if (!t) return
    const load = () => void t.meetings(tag).then(setNotes).catch(() => setNotes([]))
    load()
    return t.onChange(load)
  }, [tag])
  return <main className="mg-tag-page note-page-width" data-testid="margin-tag-page">
    <h1 className="mg-tag-page-title">#{tag}</h1>
    <p className="mg-tag-page-meta">{notes ? `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` : ' '}</p>
    <div className="mg-tag-page-list">
      {notes?.map((n) => <button key={n.id} type="button" className="mg-tag-page-row" onClick={() => open(n.id)}>
        <span className="mg-tag-page-row-title">{n.title || 'Untitled'}</span>
        <span className="mg-tag-page-row-date">{new Date(n.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
      </button>)}
    </div>
  </main>
}
