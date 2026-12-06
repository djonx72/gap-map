/**
 * StudentTopicRow — single student performance row on TopicInsightsPage.
 */
import { Link } from 'react-router-dom'
import LevelChip from './LevelChip.jsx'

export default function StudentTopicRow({ classId, student }) {
  if (!student) return null

  const noAttempts = !student.attempts || student.level === 'none'
  const pct =
    !noAttempts && student.accuracy !== null && student.accuracy !== undefined
      ? `${Math.round(student.accuracy * 100)}%`
      : null

  return (
    <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-border-subtle last:border-b-0">
      <Link
        to={`/class/${classId}/insights/students/${student.id}`}
        className={`text-sm font-medium underline-offset-4 hover:underline transition-colors duration-150 truncate ${
          noAttempts ? 'text-slate' : 'text-ink'
        }`}
      >
        {student.full_name}
      </Link>

      {noAttempts ? (
        <span className="text-xs text-slate">
          Hasn&apos;t answered yet
        </span>
      ) : (
        <div className="flex items-center gap-3.5 shrink-0">
          <span className="text-xs font-semibold tabular-nums text-charcoal">
            {pct}
          </span>
          <LevelChip level={student.level} />
        </div>
      )}
    </div>
  )
}
