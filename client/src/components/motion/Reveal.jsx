import { useEffect, useRef, useState } from 'react'
import { markMotionOk, supportsViewTimeline } from '../../lib/motion.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

/**
 * Reveal — progressive-enhancement scroll reveal.
 *
 * Uses CSS `animation-timeline: view()` when supported, and falls back to
 * IntersectionObserver under `html.motion-ok` otherwise. Visible by default
 * if CSS or JS fails, and immediate under reduced motion.
 */
export default function Reveal({
  as: Tag = 'div',
  index = 0,
  className = '',
  style,
  children,
  ...rest
}) {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const [revealed, setRevealed] = useState(() => reduced || supportsViewTimeline())

  useEffect(() => {
    markMotionOk()

    if (reduced || supportsViewTimeline()) {
      setRevealed(true)
      return undefined
    }

    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setRevealed(true)
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealed(true)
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

  return (
    <Tag
      ref={ref}
      className={`reveal ${className}`.trim()}
      data-revealed={revealed ? 'true' : 'false'}
      style={{ '--i': index, ...style }}
      {...rest}
    >
      {children}
    </Tag>
  )
}
