/**
 * SignaturePanel — visual accent for auth pages on ink navy (#16293B).
 *
 * - Brand gap line draws on load (pathLength=1) and an amber dot travels along it once.
 * - Three system stage labels fade in sequence.
 * - Slow ambient breathing glow pauses off-screen, when document.hidden, and under reduced motion.
 * - Subtle pointer parallax on hover-capable fine-pointer devices.
 */
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const GAP_PATH = 'M24 88 H112 C146 88 158 140 190 140 C222 140 234 56 268 56 H356'

const STAGES = [
  { x: '18%', label: 'Assess', sub: 'Short class quiz' },
  { x: '50%', label: 'Detect gap', sub: 'Trace root cause' },
  { x: '82%', label: 'Close it', sub: 'Focused reteach' },
]

export default function SignaturePanel() {
  const reduced = useReducedMotion()
  const panelRef = useRef(null)
  const stageRef = useRef(null)
  const [inView, setInView] = useState(true)
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  )

  useEffect(() => {
    const el = panelRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting)
        }
      },
      { threshold: 0.05 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    const onVis = () => setTabHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Subtle pointer parallax on hover-capable fine-pointer devices only
  useEffect(() => {
    if (reduced) return undefined
    const panel = panelRef.current
    const stage = stageRef.current
    if (!panel || !stage || typeof window === 'undefined') return undefined

    const isHoverFine =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!isHoverFine) return undefined

    let rafId = 0
    let px = 0
    let py = 0

    const apply = () => {
      rafId = 0
      stage.style.setProperty('--px', `${px.toFixed(2)}px`)
      stage.style.setProperty('--py', `${py.toFixed(2)}px`)
    }

    const onMove = (e) => {
      const rect = panel.getBoundingClientRect()
      const nx = ((e.clientX - rect.left) / (rect.width || 1) - 0.5) * 2
      const ny = ((e.clientY - rect.top) / (rect.height || 1) - 0.5) * 2
      px = nx * 7
      py = ny * 5
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    const onLeave = () => {
      px = 0
      py = 0
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    panel.addEventListener('pointermove', onMove, { passive: true })
    panel.addEventListener('pointerleave', onLeave, { passive: true })
    return () => {
      panel.removeEventListener('pointermove', onMove)
      panel.removeEventListener('pointerleave', onLeave)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [reduced])

  const glowPaused = reduced || !inView || tabHidden

  return (
    <div
      ref={panelRef}
      className="gm-panel-fade flex flex-col items-center justify-center h-full w-full relative overflow-hidden bg-ink"
      aria-hidden="true"
    >
      {/* Slow ambient breathing amber glow (pauses off-screen, hidden, reduced motion) */}
      <div
        data-paused={glowPaused ? 'true' : 'false'}
        className="gm-sig-breathe pointer-events-none absolute h-80 w-80 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(226, 150, 60, 0.24) 0%, rgba(226, 150, 60, 0) 70%)',
        }}
      />

      {/* Interactive parallax stage */}
      <div
        ref={stageRef}
        className="gm-sig-parallax relative z-10 w-full max-w-md px-8 py-10 flex-1 flex flex-col items-center justify-center gap-8"
      >
        <svg
          viewBox="0 0 380 180"
          fill="none"
          className="w-full h-auto overflow-visible"
        >
          {/* Subtle reference baseline */}
          <line
            x1="24"
            y1="88"
            x2="356"
            y2="88"
            stroke="rgba(246, 245, 241, 0.12)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Brand gap line drawing on load */}
          <path
            id="gm-sig-gap-path"
            d={GAP_PATH}
            pathLength={1}
            stroke="#E2963C"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="gm-sig-line"
          />

          {/* Resting gap-point highlight */}
          <circle cx="190" cy="140" r="4" fill="#E2963C" opacity="0.9" />

          {/* Dot travelling along the gap line once (skipped under reduced motion) */}
          {!reduced && (
            <circle r="4.5" fill="#FDFCF9" stroke="#E2963C" strokeWidth="2">
              <animateMotion
                dur="1.1s"
                begin="0.15s"
                fill="freeze"
                calcMode="spline"
                keySplines="0.22 1 0.36 1"
                keyTimes="0;1"
                path={GAP_PATH}
              />
            </circle>
          )}
        </svg>

        {/* Sequentially fading stage labels */}
        <div className="grid grid-cols-3 gap-3 w-full text-center">
          {STAGES.map((stage, idx) => (
            <div
              key={stage.label}
              className="gm-sig-label flex flex-col gap-1"
              style={{ '--i': idx }}
            >
              <span className="font-display text-sm font-medium text-paper">
                {stage.label}
              </span>
              <span className="text-[11px] text-slate leading-snug">
                {stage.sub}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Subtle bottom tagline */}
      <div
        className="relative z-10 w-full px-8 pb-8 text-center"
        style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '1.25rem' }}
      >
        <p
          className="text-xs font-sans font-medium uppercase text-slate"
          style={{ letterSpacing: '0.1em' }}
        >
          Diagnosis, not just scoring
        </p>
      </div>
    </div>
  )
}
