/**
 * TopicSummaryHeader — top header for TopicInsightsPage.
 *
 * Props:
 *  - classId: string
 *  - topic: { key, label, question_count } | null
 *  - summary: { attempts, correct, accuracy, students_attempted, students_total } | null
 *  - loading: boolean
 */
import { Link } from 'react-router-dom'
import SkeletonBlock from '../common/SkeletonBlock.jsx'

export default function TopicSummaryHeader({ classId, topic, summary, loading = false }) {
  const accuracy = summary?.accuracy ?? null
  const attempted = summary?.students_attempted ?? 0
  const total = summary?.students_total ?? 0

  const summaryLine =
    attempted === 0 || accuracy === null || accuracy === undefined
      ? `No answers yet across ${total} ${total === 1 ? 'student' : 'students'}`
      : `${Math.round(accuracy * 100)}% correct across ${attempted} of ${total} ${total === 1 ? 'student' : 'students'}`

  return (
    <header className="flex flex-col gap-3">
      <div>
        <Link
          to={`/class/${classId}/insights`}
          className="inline-flex items-center gap-1.5 text-sm font-medium transition-colors duration-150"
          style={{ color: '#8A94A6' }}
          onMouseEnter={e => { e.currentTarget.style.color = '#16293B' }}
          onMouseLeave={e => { e.currentTarget.style.color = '#8A94A6' }}
        >
          <span aria-hidden="true">←</span>
          Back to insights
        </Link>
      </div>

      {loading ? (
        <div className="flex flex-col gap-2">
          <SkeletonBlock width="240px" height="38px" radius="0.375rem" />
          <SkeletonBlock width="220px" height="18px" radius="0.25rem" />
        </div>
      ) : (
        <div>
          <h1
            className="font-display text-3xl md:text-4xl font-semibold leading-tight"
            style={{ color: '#16293B' }}
          >
            {topic?.label ?? 'Topic'}
          </h1>
          <p className="text-sm font-medium mt-1.5" style={{ color: '#26313D' }}>
            {summaryLine}
          </p>
        </div>
      )}
    </header>
  )
}
