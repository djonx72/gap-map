import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const PATHS = {
  signature: 'M2 14 C 24 14, 34 4, 56 8 S 88 18, 118 6',
  empty: 'M4 22 C 28 22, 42 6, 68 12 C 86 16, 98 20, 116 8',
  loader: 'M2 6 L 118 6',
}

const VIEWBOXES = {
  signature: '0 0 120 22',
  empty: '0 0 120 28',
  loader: '0 0 120 12',
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n))
}

/**
 * GapLine — signature SVG path using `pathLength="1"` that draws on.
 *
 * Props:
 * - progress?: number (0..1) — controlled draw progress (e.g. loader)
 * - variant?: 'signature' | 'empty' | 'loader'
 * - d?: custom SVG path data
 * - viewBox?: custom viewBox
 * - strokeWidth?: number (default 1.75)
 * - className?: string
 * - ariaLabel?: string (if omitted, decorative aria-hidden)
 */
export default function GapLine({
  progress,
  variant = 'signature',
  d,
  viewBox,
  strokeWidth = 1.75,
  className = '',
  ariaLabel,
}) {
  const reduced = useReducedMotion()
  const svgRef = useRef(null)
  const isControlled = typeof progress === 'number'
  const [drawn, setDrawn] = useState(() => reduced || isControlled)

  useEffect(() => {
    if (isControlled) return undefined
    if (reduced) {
      setDrawn(true)
      return undefined
    }

    const el = svgRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setDrawn(true)
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setDrawn(true)
            observer.disconnect()
            break
          }
        }
      },
      { threshold: 0.1 }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [isControlled, reduced])

  const pathD = d || PATHS[variant] || PATHS.signature
  const box = viewBox || VIEWBOXES[variant] || VIEWBOXES.signature

  const dashOffset = isControlled
    ? 1 - clamp01(progress)
    : drawn
      ? 0
      : 1

  return (
    <svg
      ref={svgRef}
      viewBox={box}
      fill="none"
      className={`overflow-visible text-amber ${className}`.trim()}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel || undefined}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <path
        d={pathD}
        pathLength={1}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          strokeDasharray: 1,
          strokeDashoffset: dashOffset,
          transition: reduced
            ? 'none'
            : isControlled
              ? 'stroke-dashoffset 160ms var(--ease-out)'
              : 'stroke-dashoffset 520ms var(--ease-out)',
        }}
      />
    </svg>
  )
}
