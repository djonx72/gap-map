import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const TONE_MAP = {
  amber: 'bg-amber',
  sage: 'bg-sage',
  ink: 'bg-ink',
  brick: 'bg-brick',
}

/**
 * ProgressBar — GPU-composited progress indicator using `transform: scaleX`.
 * Never animates `width`.
 */
export default function ProgressBar({
  value = 0,
  max = 100,
  tone = 'amber',
  label = 'Progress',
  height = 6,
  className = '',
}) {
  const reduced = useReducedMotion()
  const safeMax = max > 0 ? max : 100
  const clamped = Math.max(0, Math.min(safeMax, Number(value) || 0))
  const ratio = clamped / safeMax
  const fillClass = TONE_MAP[tone] || TONE_MAP.amber

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={clamped}
      className={`w-full overflow-hidden rounded-full bg-control-bg ${className}`.trim()}
      style={{ height }}
    >
      <div
        className={`h-full w-full origin-left rounded-full ${fillClass}`}
        style={{
          transform: `scaleX(${ratio})`,
          transition: reduced ? 'none' : 'transform var(--dur-slow) var(--ease-out)',
        }}
      />
    </div>
  )
}
