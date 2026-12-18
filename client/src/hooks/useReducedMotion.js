import { useState, useEffect } from 'react'
import { prefersReducedMotion } from '../lib/motion.js'

/**
 * Subscribes to `(prefers-reduced-motion: reduce)` and the dev-only
 * `html[data-reduced-motion="true"]` attribute so components respond live.
 */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => prefersReducedMotion())

  useEffect(() => {
    const update = () => setReduced(prefersReducedMotion())
    update()

    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null

    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', update)
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(update)
      }
    }

    let observer = null
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      observer = new MutationObserver(update)
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-reduced-motion'],
      })
    }

    return () => {
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', update)
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(update)
        }
      }
      observer?.disconnect()
    }
  }, [])

  return reduced
}
