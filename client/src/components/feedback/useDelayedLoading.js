import { useEffect, useRef, useState } from 'react'

/**
 * useDelayedLoading — prevents flash for fast loads (< delay ms) and prevents
 * flicker for slow loads by keeping the loading indicator visible for at least
 * `min` ms once shown.
 *
 * @param {boolean} isLoading
 * @param {{ delay?: number, min?: number }} [options]
 * @returns {boolean}
 */
export function useDelayedLoading(isLoading, { delay = 150, min = 300 } = {}) {
  const [visible, setVisible] = useState(false)
  const shownAtRef = useRef(null)
  const delayTimerRef = useRef(null)
  const minTimerRef = useRef(null)

  useEffect(() => {
    if (isLoading) {
      if (minTimerRef.current) {
        clearTimeout(minTimerRef.current)
        minTimerRef.current = null
      }
      if (!visible && !delayTimerRef.current) {
        delayTimerRef.current = setTimeout(() => {
          delayTimerRef.current = null
          shownAtRef.current = Date.now()
          setVisible(true)
        }, delay)
      }
    } else {
      if (delayTimerRef.current) {
        clearTimeout(delayTimerRef.current)
        delayTimerRef.current = null
      }
      if (visible) {
        const elapsed = shownAtRef.current ? Date.now() - shownAtRef.current : min
        const remaining = Math.max(0, min - elapsed)
        if (remaining === 0) {
          shownAtRef.current = null
          setVisible(false)
        } else if (!minTimerRef.current) {
          minTimerRef.current = setTimeout(() => {
            minTimerRef.current = null
            shownAtRef.current = null
            setVisible(false)
          }, remaining)
        }
      }
    }
  }, [isLoading, delay, min, visible])

  useEffect(() => {
    return () => {
      if (delayTimerRef.current) clearTimeout(delayTimerRef.current)
      if (minTimerRef.current) clearTimeout(minTimerRef.current)
    }
  }, [])

  return visible
}
