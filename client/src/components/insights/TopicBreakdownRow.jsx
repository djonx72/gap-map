/**
 * TopicBreakdownRow — single topic mastery row on StudentInsightsPage.
 */
import { Link } from 'react-router-dom'
import LevelChip from './LevelChip.jsx'

const BAR_FILL_CLASSES = {
  strong: 'bg-sage',
  weak: 'bg-amber',
  critical: 'bg-brick',
  none: 'bg-transparent',
}

export default function TopicBreakdownRow({ classId, topic, groupBy = 'topic', quizId = '' }) {
  if (!topic) return null

  const isNone = topic.level === 'none' || topic.accuracy === null || topic.accuracy === undefined
  const pct = isNone ? 0 : Math.round(topic.accuracy * 100)
  const fillClass = BAR_FILL_CLASSES[topic.level] ?? BAR_FILL_CLASSES.none
  const params = new URLSearchParams()
  params.set('key', topic.key)
  if (groupBy && groupBy !== 'topic') params.set('groupBy', groupBy)
  if (quizId) params.set('quizId', quizId)

  return (
    <div className="py-3.5 px-4 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 border-b border-border-subtle last:border-b-0">
      <div className="sm:w-44 shrink-0 min-w-0">
        <Link
          to={`/class/${classId}/insights/topic?${params.toString()}`}
          className={`text-sm font-medium underline-offset-4 hover:underline transition-colors duration-150 block truncate ${
            isNone ? 'text-slate' : 'text-ink'
          }`}
        >
          {topic.label}
        </Link>
      </div>

      {isNone ? (
        <div className="flex-1 flex items-center justify-between gap-3">
          <span className="text-xs text-slate">No answers yet</span>
          <LevelChip level="none" />
        </div>
      ) : (
        <div className="flex-1 flex items-center gap-3.5 min-w-0">
          <div
            className="flex-1 h-2 rounded-full overflow-hidden bg-slate/15"
            aria-hidden="true"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${fillClass}`}
              style={{ width: `${Math.max(pct, 2)}%` }}
            />
          </div>

          <span className="text-xs font-semibold tabular-nums w-10 text-right shrink-0 text-charcoal">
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
