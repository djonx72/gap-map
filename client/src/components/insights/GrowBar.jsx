import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

/**
 * GrowBar — proportional horizontal bar animated strictly via `transform: scaleX`
 * when scrolled into view (never animates `width`). Instant under reduced motion.
 */
export default function GrowBar({
  ratio = 0,
  fillClass = 'bg-amber',
  heightClass = 'h-1.5',
  className = '',
}) {
  const reduced = useReducedMotion()
  const ref = useRef(null)
  const [inView, setInView] = useState(() => reduced)

  useEffect(() => {
    if (reduced) {
      setInView(true)
      return undefined
    }
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true)
            observer.disconnect()
            break
          }
        }
      },
      { threshold: 0.1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [reduced])

  const clamped = Math.max(0.02, Math.min(1, Number(ratio) || 0))

  return (
    <div
      ref={ref}
      className={`w-full ${heightClass} rounded-full overflow-hidden bg-slate/15 ${className}`.trim()}
      aria-hidden="true"
    >
      <div
        className={`h-full w-full origin-left rounded-full ${fillClass}`}
        style={{
          transform: inView ? `scaleX(${clamped})` : 'scaleX(0)',
          transition: reduced ? 'none' : 'transform 420ms var(--ease-out)',
        }}
      />
    </div>
  )
}
