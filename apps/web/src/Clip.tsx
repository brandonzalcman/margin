// A product clip on the page: the Remotion Player, wide on a desktop and tall on a phone. It plays while it's on
// screen and pauses when it isn't. With reduced motion it shows a still of the finished note and plays only when asked.
import { Player, type PlayerRef } from '@remotion/player'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CLIPS, FPS, TALL, WIDE, type ClipId } from './clips/registry'

const media = (q: string) => ({
  subscribe: (fn: () => void) => {
    const m = window.matchMedia(q)
    m.addEventListener('change', fn)
    return () => m.removeEventListener('change', fn)
  },
  get: () => window.matchMedia(q).matches,
})
const narrowQ = media('(max-width: 640px)')
const reducedQ = media('(prefers-reduced-motion: reduce)')
export const useNarrow = () => useSyncExternalStore(narrowQ.subscribe, narrowQ.get, () => false)
export const useReducedMotion = () => useSyncExternalStore(reducedQ.subscribe, reducedQ.get, () => false)

/** ?at=9.5 holds every clip still at that second: for checking a moment of a clip by eye */
const heldAt = (() => {
  const v = Number(new URLSearchParams(window.location.search).get('at'))
  return Number.isFinite(v) && v > 0 ? v : null
})()

export function Clip({ id, label }: { id: ClipId; label: string }) {
  const clip = CLIPS[id]
  const narrow = useNarrow()
  const reduced = useReducedMotion()
  const size = narrow ? TALL : WIDE
  const player = useRef<PlayerRef>(null)
  const box = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  // with reduced motion nothing moves until asked; otherwise it plays whenever it's on screen, unless paused
  const [wanted, setWanted] = useState(!reduced && heldAt === null)
  const [playing, setPlaying] = useState(false)

  useEffect(() => setWanted(!reduced && heldAt === null), [reduced])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const p = player.current
    if (!p) return
    if (visible && wanted) p.play()
    else p.pause()
  }, [visible, wanted, narrow])

  useEffect(() => {
    const p = player.current
    if (!p) return
    const on = () => setPlaying(true)
    const off = () => setPlaying(false)
    p.addEventListener('play', on)
    p.addEventListener('pause', off)
    return () => {
      p.removeEventListener('play', on)
      p.removeEventListener('pause', off)
    }
  }, [narrow])

  return (
    <figure className="clip" ref={box}>
      <div className="clip-stage" aria-hidden="true" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
        <Player
          key={narrow ? 'tall' : 'wide'}
          ref={player}
          component={clip.component}
          durationInFrames={clip.seconds * FPS}
          fps={FPS}
          compositionWidth={size.width}
          compositionHeight={size.height}
          initialFrame={heldAt !== null ? Math.min(Math.round(heldAt * FPS), clip.seconds * FPS - 1) : reduced ? Math.round(clip.still * FPS) : 0}
          loop
          controls={false}
          clickToPlay={false}
          doubleClickToFullscreen={false}
          spaceKeyToPlayOrPause={false}
          acknowledgeRemotionLicense
          style={{ width: '100%', height: '100%' }}
        />
      </div>
      <figcaption className="clip-caption">
        <span className="visually-hidden">{label}</span>
        <button type="button" className="clip-toggle" onClick={() => setWanted(!playing)} aria-label={playing ? `Pause the clip: ${label}` : `Play the clip: ${label}`}>
          {playing ? 'Pause' : 'Play'}
        </button>
      </figcaption>
    </figure>
  )
}
