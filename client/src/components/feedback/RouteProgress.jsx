import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { ProgressContext, useProgress } from './routeProgressContext.js'

const SHOW_DELAY_MS = 120
const TRICKLE_INTERVAL_MS = 180
const COMPLETE_FADE_MS = 240

/**
 * RouteProgressProvider — manages a top amber hairline that appears only after
 * 120ms of pending work, trickles to ~80%, and completes to 100% with a fade.
 *
 * Works with declarative <BrowserRouter> via:
 * 1. <RouteProgressTrigger /> mounted inside lazy-route <Suspense> fallbacks
 * 2. useProgress().start() / done() for page data loads
 */
export function RouteProgressProvider({ children }) {
  const reduced = useReducedMotion()
  const activeCountRef = useRef(0)
  const delayTimerRef = useRef(null)
  const trickleTimerRef = useRef(null)
  const hideTimerRef = useRef(null)

  const [state, setState] = useState({ visible: false, progress: 0, fading: false })

  const clearTimers = useCallback(() => {
    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current)
      delayTimerRef.current = null
    }
    if (trickleTimerRef.current) {
      clearInterval(trickleTimerRef.current)
      trickleTimerRef.current = null
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const start = useCallback(() => {
    activeCountRef.current += 1
    if (activeCountRef.current > 1) return

    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }

    delayTimerRef.current = setTimeout(() => {
      delayTimerRef.current = null
      setState({ visible: true, progress: 0.18, fading: false })
      trickleTimerRef.current = setInterval(() => {
        setState((prev) => {
          if (!prev.visible || prev.fading) return prev
          const next = prev.progress + (0.8 - prev.progress) * 0.22
          return { ...prev, progress: Math.min(0.8, next) }
        })
      }, TRICKLE_INTERVAL_MS)
    }, SHOW_DELAY_MS)
  }, [])

  const done = useCallback(() => {
    activeCountRef.current = Math.max(0, activeCountRef.current - 1)
    if (activeCountRef.current > 0) return

    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current)
      delayTimerRef.current = null
      return
    }

    if (trickleTimerRef.current) {
      clearInterval(trickleTimerRef.current)
      trickleTimerRef.current = null
    }

    setState((prev) => {
      if (!prev.visible) return prev
      return { visible: true, progress: 1, fading: true }
    })

    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null
      setState({ visible: false, progress: 0, fading: false })
    }, reduced ? 0 : COMPLETE_FADE_MS)
  }, [reduced])

  useEffect(() => clearTimers, [clearTimers])

  const api = useMemo(() => ({ start, done }), [start, done])

  return (
    <ProgressContext.Provider value={api}>
      {children}
      {state.visible && (
        <div
          role="progressbar"
          aria-label="Page loading"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(state.progress * 100)}
          data-testid="route-progress"
          className="pointer-events-none fixed top-0 left-0 right-0 z-60 h-[2px]"
          style={{
            opacity: state.fading ? 0 : 1,
            transition: reduced ? 'none' : `opacity ${COMPLETE_FADE_MS}ms var(--ease-out)`,
          }}
        >
          <div
            className="h-full w-full origin-left bg-amber"
            style={{
              transform: `scaleX(${state.progress})`,
              transition: reduced ? 'none' : 'transform 180ms var(--ease-out)',
            }}
          />
        </div>
      )}
    </ProgressContext.Provider>
  )
}

/**
 * Mount inside a Suspense fallback to drive the RouteProgress bar automatically.
 */
export function RouteProgressTrigger() {
  const { start, done } = useProgress()
  useEffect(() => {
    start()
    return () => done()
  }, [start, done])
  return null
}
