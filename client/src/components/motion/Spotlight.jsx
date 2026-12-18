import { useEffect, useRef } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

/**
 * Spotlight — pointer-following subtle radial highlight on cards via CSS variables.
 * Active only on hover-capable pointer-fine devices with passive listeners + rAF throttling.
 */
export default function Spotlight({
  as: Tag = 'div',
  className = '',
  children,
  ...rest
}) {
  const ref = useRef(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    if (reduced) return undefined
    const el = ref.current
    if (!el || typeof window === 'undefined') return undefined

    const isHoverFine =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!isHoverFine) return undefined

    let rafId = 0
    let lastX = 0
    let lastY = 0

    const update = () => {
      rafId = 0
      el.style.setProperty('--spot-x', `${lastX}px`)
      el.style.setProperty('--spot-y', `${lastY}px`)
    }

    const onPointerMove = (e) => {
      const rect = el.getBoundingClientRect()
      lastX = e.clientX - rect.left
      lastY = e.clientY - rect.top
      if (!rafId) {
        rafId = window.requestAnimationFrame(update)
      }
    }

    el.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => {
      el.removeEventListener('pointermove', onPointerMove)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [reduced])

  return (
    <Tag ref={ref} className={`gm-spotlight ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  )
}
