import { useCallback, useEffect, useMemo, useRef } from 'react'
import { loadAnime } from '../../lib/motion.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

/**
 * CountUp — animated numeric counter writing directly to `textContent` via ref
 * (never per-frame React state). Uses Intl.NumberFormat and tabular-nums.
 *
 * Guarantees:
 * - Final value is present in the DOM from initial render with an aria-label.
 * - Starts once when in view, and can animate smoothly from previous to new value.
 * - Shows final value immediately under prefers-reduced-motion.
 */
export default function CountUp({
  value = 0,
  locale,
  formatOptions,
  prefix = '',
  suffix = '',
  duration = 520,
  className = '',
  ariaLabel,
}) {
  const reduced = useReducedMotion()
  const spanRef = useRef(null)
  const hasAnimatedInViewRef = useRef(false)
  const prevValueRef = useRef(null)

  const formatKey = JSON.stringify(formatOptions ?? null)
  const formatter = useMemo(() => {
    const parsed = formatKey === 'null' ? undefined : JSON.parse(formatKey)
    return new Intl.NumberFormat(locale, parsed)
  }, [locale, formatKey])

  const formatValue = useCallback(
    (n) => `${prefix}${formatter.format(n)}${suffix}`,
    [prefix, formatter, suffix]
  )
  const finalFormatted = formatValue(value)

  useEffect(() => {
    const el = spanRef.current
    if (!el) return undefined

    if (reduced) {
      el.textContent = finalFormatted
      prevValueRef.current = value
      hasAnimatedInViewRef.current = true
      return undefined
    }

    let cancelled = false
    let activeAnim = null
    let observer = null

    const runAnimation = async (fromVal, toVal) => {
      if (cancelled || fromVal === toVal) {
        if (el) el.textContent = formatValue(toVal)
        prevValueRef.current = toVal
        return
      }

      const counter = { current: fromVal }
      try {
        const { animate } = await loadAnime()
        if (cancelled) return
        activeAnim = animate(counter, {
          current: toVal,
          duration: Math.min(duration, 600),
          ease: 'outExpo',
          onUpdate: () => {
            if (!cancelled && spanRef.current) {
              const rounded = Number.isInteger(toVal) && Number.isInteger(fromVal)
                ? Math.round(counter.current)
                : Number(counter.current.toFixed(2))
              spanRef.current.textContent = formatValue(rounded)
            }
          },
          onComplete: () => {
            if (!cancelled && spanRef.current) {
              spanRef.current.textContent = formatValue(toVal)
              prevValueRef.current = toVal
            }
          },
        })
      } catch {
        if (!cancelled && spanRef.current) {
          spanRef.current.textContent = formatValue(toVal)
          prevValueRef.current = toVal
        }
      }
    }

    if (hasAnimatedInViewRef.current) {
      const fromVal = prevValueRef.current ?? 0
      runAnimation(fromVal, value)
    } else if (typeof IntersectionObserver === 'undefined') {
      hasAnimatedInViewRef.current = true
      runAnimation(0, value)
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              hasAnimatedInViewRef.current = true
              observer.disconnect()
              runAnimation(0, value)
              break
            }
          }
        },
        { threshold: 0.1 }
      )
      observer.observe(el)
    }

    return () => {
      cancelled = true
      observer?.disconnect()
      if (activeAnim && typeof activeAnim.pause === 'function') {
        activeAnim.pause()
      }
      prevValueRef.current = value
    }
  }, [value, reduced, duration, formatValue, finalFormatted])

  return (
    <span
      ref={spanRef}
      className={`tabular-nums ${className}`.trim()}
      aria-label={ariaLabel || finalFormatted}
    >
      {finalFormatted}
    </span>
  )
}
