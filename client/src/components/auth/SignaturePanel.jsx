/**
 * SignaturePanel — visual accent for auth pages on ink navy (#16293B).
 *
 * Restores the original `/signature-panel.png` system diagram alongside:
 * - Subtle pointer parallax on hover-capable fine-pointer devices
 * - Slow ambient breathing glow (pauses off-screen, when document.hidden, and under reduced motion)
 * - Drawn brand gap line (pathLength=1) with a single travelling dot and sequential stage labels
 */
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const GAP_PATH = 'M12 20 H102 C132 20 142 42 170 42 C198 42 208 8 238 8 H328'

const STAGES = [
  { label: 'Assess' },
  { label: 'Detect gap' },
  { label: 'Close it' },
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

      {/* Original system diagram image + subtle parallax */}
      <div
        ref={stageRef}
        className="gm-sig-parallax relative z-10 w-full flex-1 flex flex-col items-center justify-center px-6 py-8 gap-6"
      >
        <img
          src="/signature-panel.png"
          alt="Diagram showing how GapMap works: a teacher sets questions, students answer, and the platform detects and helps close specific knowledge gaps."
          className="w-full h-auto object-contain"
          style={{ maxWidth: '400px', maxHeight: '400px' }}
          draggable="false"
        />

        {/* Compact animated brand gap line + sequential stage labels */}
        <div className="w-full max-w-xs flex flex-col items-center gap-2.5">
          <svg
            viewBox="0 0 340 50"
            fill="none"
            className="w-full h-10 overflow-visible"
          >
            <path
              d={GAP_PATH}
              pathLength={1}
              stroke="#E2963C"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="gm-sig-line"
            />
            <circle cx="170" cy="42" r="3" fill="#E2963C" opacity="0.9" />
            {!reduced && (
              <circle r="3.5" fill="#FDFCF9" stroke="#E2963C" strokeWidth="1.75">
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

          <div className="grid grid-cols-3 gap-2 w-full text-center">
            {STAGES.map((stage, idx) => (
              <span
                key={stage.label}
                className="gm-sig-label text-[11px] font-medium text-paper/80"
                style={{ '--i': idx }}
              >
                {stage.label}
              </span>
            ))}
          </div>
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
