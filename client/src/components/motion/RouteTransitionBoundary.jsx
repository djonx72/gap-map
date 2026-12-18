import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { markMotionOk } from '../../lib/motion.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

/**
 * RouteTransitionBoundary — persistent boundary wrapping the routed outlet.
 *
 * Router transition strategy:
 * - React is 19.2.7 (< 19.3), so React's <ViewTransition> is unavailable.
 * - App uses declarative <BrowserRouter> (react-router-dom 7.18.0), where
 *   React Router's `viewTransition` prop is not supported (requires Data Router).
 * - Native View Transitions API is therefore skipped at the router level; this
 *   boundary preserves ProtectedRoute and auth redirects without remounting,
 *   scrolls to top on route change unless a #hash is present, and applies a
 *   subtle 220ms cross-fade + 8px rise when motion is enabled.
 */
export default function RouteTransitionBoundary({ children }) {
  const { pathname, hash } = useLocation()
  const reduced = useReducedMotion()
  const wrapperRef = useRef(null)
  const prevPathRef = useRef(pathname)

  useEffect(() => {
    markMotionOk()
  }, [])

  useEffect(() => {
    const isRouteChange = prevPathRef.current !== pathname
    prevPathRef.current = pathname
    if (!isRouteChange) return

    if (!hash && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }

    if (reduced) return

    const el = wrapperRef.current
    if (!el || typeof el.animate !== 'function') return

    el.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      {
        duration: 220,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }
    )
  }, [pathname, hash, reduced])

  return (
    <div ref={wrapperRef} className="min-h-full">
      {children}
    </div>
  )
}
