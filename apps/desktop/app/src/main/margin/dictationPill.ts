// Margin: the pill that shows while you dictate, low in the middle of the screen you're on. It never takes the focus
// (the words go to the app you're in): Margin's mark moving to your voice and the words as they're heard, in the
// design system's ink, with signal orange only while it listens.
import { BrowserWindow, screen } from 'electron'
import type { Pill } from './dictation'

const W = 420, H = 64

const page = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html,body{margin:0;height:100%;background:transparent;overflow:hidden;font:600 13px/18px -apple-system,"Manrope",system-ui,sans-serif;-webkit-user-select:none;cursor:default}
  .pill{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:${W - 24}px;height:40px;padding:0 16px 0 12px;
    border-radius:999px;background:#17150f;color:#f7f5ef;box-shadow:0 6px 24px rgba(0,0,0,.28);transition:opacity .15s}
  .bars{display:flex;align-items:center;gap:3px;height:18px}
  .bars i{display:block;width:3px;height:18px;border-radius:2px;background:#ff5a1f;transform-origin:center;transition:transform .08s}
  .note .bars i{background:#8c877c}
  .text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;direction:rtl;text-align:left;max-width:330px}
  .text span{direction:ltr;unicode-bidi:plaintext}
  .muted{color:#a8a397;font-weight:500}
</style></head><body><div class="pill" id="p"><div class="bars"><i></i><i></i><i></i></div><div class="text" id="t"><span class="muted">Listening…</span></div></div>
<script>
  const bars=[...document.querySelectorAll('.bars i')],base=[.55,1,.55],t=document.getElementById('t'),p=document.getElementById('p')
  const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))
  window.set=(s)=>{
    p.className='pill'+(s.note?' note':'')
    if(s.level!==undefined)bars.forEach((b,i)=>b.style.transform='scaleY('+Math.max(.3,Math.min(1,base[i]*(.45+s.level*14)))+')')
    if(s.text!==undefined)t.innerHTML=s.text?'<span>'+esc(s.text)+'</span>':'<span class="muted">Listening…</span>'
    if(s.note)t.innerHTML='<span class="muted">'+esc(s.note)+'</span>'
  }
</script></body></html>`

export function dictationPill(): Pill {
  let win: BrowserWindow | undefined, hideTimer: NodeJS.Timeout | undefined, ready: Promise<void> | undefined
  const make = () => {
    if (win && !win.isDestroyed()) return win
    win = new BrowserWindow({
      width: W, height: H, show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false,
      skipTaskbar: true, hasShadow: false, alwaysOnTop: true, fullscreenable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true },
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    win.setIgnoreMouseEvents(true)
    ready = win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`).catch(() => {})
    win.on('closed', () => { win = undefined })
    return win
  }
  const place = (w: BrowserWindow) => {
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    w.setBounds({ x: Math.round(area.x + (area.width - W) / 2), y: Math.round(area.y + area.height - H - 48), width: W, height: H })
  }
  const set = (s: Record<string, unknown>) => { const w = win; if (w && !w.isDestroyed()) void ready?.then(() => w.webContents.executeJavaScript(`window.set(${JSON.stringify(s)})`).catch(() => {})) }
  const show = () => { clearTimeout(hideTimer); const w = make(); place(w); if (!w.isVisible()) w.showInactive() }
  return {
    listen() { show(); set({ text: '', level: 0 }) },
    level: (v) => set({ level: v }),
    words: (text) => set({ text }),
    done() { clearTimeout(hideTimer); win?.hide() },
    note(text) { show(); set({ note: text }); hideTimer = setTimeout(() => win?.hide(), 3500) },
  }
}
