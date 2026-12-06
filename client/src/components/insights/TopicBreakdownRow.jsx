/**
 * TopicBreakdownRow — single topic mastery row on StudentInsightsPage.
 * Displays topic name, slim horizontal accuracy bar, percentage text, and LevelChip.
 *
 * Props:
 *  - classId: string
 *  - topic: { key, label, attempts, correct, accuracy, level }
 */
import { Link } from 'react-router-dom'
import LevelChip from './LevelChip.jsx'

const BAR_FILL_COLORS = {
  strong: '#7A9B76',
  weak: '#E2963C',
  critical: '#C0463E',
  none: 'transparent',
}

export default function TopicBreakdownRow({ classId, topic }) {
  if (!topic) return null

  const isNone = topic.level === 'none' || topic.accuracy === null || topic.accuracy === undefined
  const pct = isNone ? 0 : Math.round(topic.accuracy * 100)
  const fillColor = BAR_FILL_COLORS[topic.level] ?? BAR_FILL_COLORS.none

  return (
    <div
      className="py-3.5 px-4 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 border-b last:border-b-0"
      style={{ borderColor: '#EFECE6' }}
    >
      <div className="sm:w-44 shrink-0 min-w-0">
        <Link
          to={`/class/${classId}/insights/topic?key=${encodeURIComponent(topic.key)}`}
          className="text-sm font-medium underline-offset-4 hover:underline transition-colors duration-150 block truncate"
          style={{ color: isNone ? '#8A94A6' : '#16293B' }}
        >
          {topic.label}
        </Link>
      </div>

      {isNone ? (
        <div className="flex-1 flex items-center justify-between gap-3">
          <span className="text-xs" style={{ color: '#8A94A6' }}>
            No answers yet
          </span>
          <LevelChip level="none" />
        </div>
      ) : (
        <div className="flex-1 flex items-center gap-3.5 min-w-0">
          <div
            className="flex-1 h-2 rounded-full overflow-hidden"
            style={{ backgroundColor: 'color-mix(in srgb, #8A94A6 16%, #F6F5F1)' }}
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.max(pct, 2)}%`,
                backgroundColor: fillColor,
              }}
            />
          </div>

          <span
            className="text-xs font-semibold tabular-nums w-10 text-right shrink-0"
            style={{ color: '#26313D' }}
          >
            {pct}%
          </span>

          <div className="w-24 flex justify-end shrink-0">
            <LevelChip level={topic.level} />
          </div>
        </div>
      )}
    </div>
  )
}
