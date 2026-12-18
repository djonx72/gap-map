import { useEffect, useRef, useState } from 'react'
import CountUp from './CountUp.jsx'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const COLOR_MAP = {
  amber: 'var(--color-amber)',
  sage: 'var(--color-sage)',
  brick: 'var(--color-brick)',
  ink: 'var(--color-ink)',
}

/**
 * ScoreRing — circular mastery/score indicator with animated SVG stroke-dashoffset
 * and a tabular-nums CountUp in the centre.
 */
export default function ScoreRing({
  value = 0,
  size = 88,
  strokeWidth = 6,
  color = 'amber',
  label,
  className = '',
}) {
  const reduced = useReducedMotion()
  const ref = useRef(null)
  const clamped = Math.max(0, Math.min(100, Number(value) || 0))
  const [visible, setVisible] = useState(() => reduced)

  useEffect(() => {
    if (reduced) {
      setVisible(true)
      return undefined
    }
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true)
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

  const radius = (size - strokeWidth) / 2
  const center = size / 2
  const dashOffset = visible ? 1 - clamped / 100 : 1
  const strokeColor = COLOR_MAP[color] || COLOR_MAP.amber

  return (
    <div
      ref={ref}
      className={`relative inline-flex items-center justify-center ${className}`.trim()}
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ? `${label}: ${clamped}%` : `Score ${clamped}%`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          pathLength={1}
          transform={`rotate(-90 ${center} ${center})`}
          style={{
            strokeDasharray: 1,
            strokeDashoffset: dashOffset,
            transition: reduced ? 'none' : 'stroke-dashoffset 520ms var(--ease-out)',
          }}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-ink">
        <CountUp value={clamped} suffix="%" className="text-base font-semibold leading-none" />
        {label && (
          <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-slate">
            {label}
          </span>
        )}
      </span>
    </div>
  )
}
