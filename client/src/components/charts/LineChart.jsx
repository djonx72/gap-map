import { useState, useId } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const MIN_CONFIDENCE = 0.5

const LEVEL_WORDS = {
  strong: 'Strong',
  developing: 'Getting there',
  gap: 'Worth working on',
  not_enough_data: 'Not enough data yet',
}

const SOURCE_LABELS = {
  quiz: 'Quiz',
  diagnostic: 'Follow-up',
  practice: 'Practice',
  class: 'Class average',
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function scoreToLevelWord(score, level) {
  if (level && LEVEL_WORDS[level]) return LEVEL_WORDS[level]
  if (score >= 0.8) return LEVEL_WORDS.strong
  if (score >= 0.5) return LEVEL_WORDS.developing
  return LEVEL_WORDS.gap
}

function getPointValue(p) {
  const raw = typeof p.score === 'number' ? p.score : typeof p.avg_score === 'number' ? p.avg_score : null
  if (raw === null || Number.isNaN(raw)) return null
  return Math.max(0, Math.min(1, raw))
}

function getPointDate(p) {
  return p.at || p.week || p.date || null
}

function SourceMarker({ source, cx, cy, hollow, active }) {
  const stroke = active ? '#16293B' : '#35485C'
  const fill = hollow ? '#FFFFFF' : active ? '#D97706' : '#16293B'
  const strokeWidth = hollow ? 2 : 1.5

  if (source === 'diagnostic') {
    const r = active ? 6 : 5
    const pts = `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`
    return <polygon points={pts} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
  }
  if (source === 'practice') {
    const s = active ? 9 : 7
    return (
      <rect
        x={cx - s / 2}
        y={cy - s / 2}
        width={s}
        height={s}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    )
  }
  return <circle cx={cx} cy={cy} r={active ? 5.5 : 4.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
}

/**
 * Hand-built accessible SVG line chart with threshold bands (50% and 80%),
 * source-shaped markers, hollow low-confidence markers, hover/focus tooltip,
 * reduced-motion draw animation, and a "View as table" toggle.
 */
export default function LineChart({
  points = [],
  title = 'Progress over time',
  showLegend = true,
  className = '',
}) {
  const reduced = useReducedMotion()
  const titleId = useId()
  const [asTable, setAsTable] = useState(false)
  const [activeIndex, setActiveIndex] = useState(null)

  const normalised = (Array.isArray(points) ? points : [])
    .map((p) => ({
      at: getPointDate(p),
      score: getPointValue(p),
      confidence: typeof p.confidence === 'number' ? p.confidence : 1,
      source: p.source || 'quiz',
      levelWord: scoreToLevelWord(getPointValue(p) ?? 0, p.level),
    }))
    .filter((p) => p.score !== null)

  if (normalised.length < 2) {
    return (
      <div
        className={`rounded-xl border border-dashed border-border-input bg-paper px-5 py-6 text-center text-sm text-slate ${className}`.trim()}
      >
        Not enough data yet
      </div>
    )
  }

  const width = 560
  const height = 220
  const pad = { top: 20, right: 20, bottom: 34, left: 42 }
  const plotW = width - pad.left - pad.right
  const plotH = height - pad.top - pad.bottom

  const yFor = (val) => pad.top + plotH * (1 - val)
  const xFor = (i) =>
    normalised.length === 1
      ? pad.left + plotW / 2
      : pad.left + (plotW * i) / (normalised.length - 1)

  const pathD = normalised
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.score).toFixed(1)}`)
    .join(' ')

  const activePoint = activeIndex !== null ? normalised[activeIndex] : null
  const uniqueSources = [...new Set(normalised.map((p) => p.source))]

  return (
    <div className={`flex flex-col gap-3 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate">{title}</span>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className="text-xs font-medium text-ink underline-offset-4 hover:underline cursor-pointer bg-transparent border-0 p-0"
        >
          {asTable ? 'View as chart' : 'View as table'}
        </button>
      </div>

      {asTable ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-white">
          <table className="w-full text-left text-xs border-collapse">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b border-border bg-paper text-slate">
                <th scope="col" className="px-3 py-2 font-medium">Date</th>
                <th scope="col" className="px-3 py-2 font-medium">Score</th>
                <th scope="col" className="px-3 py-2 font-medium">Source</th>
                <th scope="col" className="px-3 py-2 font-medium">Level</th>
              </tr>
            </thead>
            <tbody>
              {normalised.map((p, i) => (
                <tr key={i} className="border-b border-border-subtle last:border-b-0 text-charcoal">
                  <td className="px-3 py-2 tabular-nums">{formatDate(p.at)}</td>
                  <td className="px-3 py-2 tabular-nums">{Math.round(p.score * 100)}%</td>
                  <td className="px-3 py-2">{SOURCE_LABELS[p.source] ?? p.source}</td>
                  <td className="px-3 py-2">{p.levelWord}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative rounded-xl border border-border bg-white p-3">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-labelledby={titleId}
            className="w-full h-auto block overflow-visible"
          >
            <title id={titleId}>{title}</title>

            {/* Threshold bands: 80-100% strong, 50-80% developing, 0-50% gap */}
            <rect x={pad.left} y={yFor(1)} width={plotW} height={yFor(0.8) - yFor(1)} fill="#EEF5F0" />
            <rect x={pad.left} y={yFor(0.8)} width={plotW} height={yFor(0.5) - yFor(0.8)} fill="#FEF6E7" />
            <rect x={pad.left} y={yFor(0.5)} width={plotW} height={yFor(0) - yFor(0.5)} fill="#FBF0EE" />

            {/* Threshold dashed guides & Y-axis labels */}
            {[0, 0.5, 0.8, 1].map((tick) => (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={yFor(tick)}
                  x2={pad.left + plotW}
                  y2={yFor(tick)}
                  stroke="#CBD5E1"
                  strokeWidth="1"
                  strokeDasharray={tick === 0.5 || tick === 0.8 ? '4 4' : undefined}
                />
                <text
                  x={pad.left - 8}
                  y={yFor(tick) + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748B"
                >
                  {Math.round(tick * 100)}%
                </text>
              </g>
            ))}

            {/* Main trajectory line */}
            <path
              d={pathD}
              fill="none"
              stroke="#16293B"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength="1"
              style={
                reduced
                  ? undefined
                  : {
                      strokeDasharray: 1,
                      strokeDashoffset: 0,
                      transition: 'stroke-dashoffset 520ms var(--ease-out)',
                    }
              }
            />

            {/* Data points */}
            {normalised.map((p, i) => {
              const cx = xFor(i)
              const cy = yFor(p.score)
              const hollow = p.confidence < MIN_CONFIDENCE
              const active = activeIndex === i
              const ariaLabel = `${formatDate(p.at)}, ${SOURCE_LABELS[p.source] ?? p.source}, ${Math.round(p.score * 100)}%, ${p.levelWord}${hollow ? ' (low confidence)' : ''}`

              return (
                <g
                  key={i}
                  tabIndex={0}
                  role="button"
                  aria-label={ariaLabel}
                  onMouseEnter={() => setActiveIndex(i)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onFocus={() => setActiveIndex(i)}
                  onBlur={() => setActiveIndex(null)}
                  className="cursor-pointer outline-none"
                >
                  <circle cx={cx} cy={cy} r={12} fill="transparent" />
                  <SourceMarker source={p.source} cx={cx} cy={cy} hollow={hollow} active={active} />
                </g>
              )
            })}

            {/* First & last X-axis date labels */}
            <text x={pad.left} y={height - 8} textAnchor="start" fontSize="11" fill="#64748B">
              {formatDate(normalised[0].at)}
            </text>
            <text x={pad.left + plotW} y={height - 8} textAnchor="end" fontSize="11" fill="#64748B">
              {formatDate(normalised[normalised.length - 1].at)}
            </text>
          </svg>

          {activePoint && (
            <div
              role="status"
              className="mt-2 rounded-lg border border-border bg-paper px-3 py-1.5 text-xs text-charcoal flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums"
            >
              <span className="font-medium">{formatDate(activePoint.at)}</span>
              <span>{SOURCE_LABELS[activePoint.source] ?? activePoint.source}</span>
              <span>{Math.round(activePoint.score * 100)}%</span>
              <span className="text-slate">{activePoint.levelWord}</span>
              {activePoint.confidence < MIN_CONFIDENCE && (
                <span className="text-slate">(early estimate)</span>
              )}
            </div>
          )}
        </div>
      )}

      {showLegend && !asTable && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate">
          {uniqueSources.map((src) => (
            <span key={src} className="inline-flex items-center gap-1.5">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <SourceMarker source={src} cx={6} cy={6} hollow={false} active={false} />
              </svg>
              <span>{SOURCE_LABELS[src] ?? src}</span>
            </span>
          ))}
          {normalised.some((p) => p.confidence < MIN_CONFIDENCE) && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <circle cx={6} cy={6} r={4} fill="#FFFFFF" stroke="#35485C" strokeWidth={1.75} />
              </svg>
              <span>Low confidence</span>
            </span>
          )}
        </div>
      )}
    </div>
  )
}
