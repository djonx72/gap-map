/**
 * InsightsSummaryStrip — one calm horizontal strip of four class figures
 * in Fraunces with small Inter labels beneath, separated by thin vertical hairlines.
 * Uses CountUp on first load and animates from previous to new values (<= 400ms) on filter change.
 */
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import CountUp from '../motion/CountUp.jsx'

export default function InsightsSummaryStrip({ overview, loading = false, error = null, onRetry }) {
  if (error) {
    return (
      <section aria-label="Class overview">
        <ErrorBanner className="flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="text-sm font-semibold underline underline-offset-2 cursor-pointer text-brick"
            >
              Try again
            </button>
          )}
        </ErrorBanner>
      </section>
    )
  }

  if (loading) {
    return (
      <section aria-label="Class overview" aria-busy="true">
        <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-border py-5">
          {[0, 1, 2, 3].map(idx => (
            <div
              key={idx}
              className={`px-4 first:pl-0 last:pr-0 py-1 border-border ${
                idx < 3 ? 'sm:border-r' : ''
              } ${idx % 2 === 0 ? 'border-r sm:border-r' : ''} ${
                idx >= 2 ? 'border-t sm:border-t-0 mt-3 pt-4 sm:mt-0 sm:pt-1' : ''
              }`}
            >
              <SkeletonBlock index={idx} width="72px" height="32px" radius="0.375rem" className="mb-2" />
              <SkeletonBlock index={idx} width="84px" height="14px" radius="0.25rem" />
            </div>
          ))}
        </div>
        <div className="mt-3 h-5">
          <SkeletonBlock index={4} width="180px" height="16px" radius="0.25rem" />
        </div>
      </section>
    )
  }

  if (!overview) return null

  const {
    student_count = 0,
    question_count = 0,
    completed_students = 0,
    class_accuracy = null,
    students_needing_attention = 0,
    needs_attention,
  } = overview

  const attentionCount = Array.isArray(needs_attention)
    ? needs_attention.length
    : students_needing_attention

  const hasAverage = class_accuracy !== null && class_accuracy !== undefined
  const averagePct = hasAverage ? Math.round(class_accuracy * 100) : null

  const stats = [
    {
      label: 'Students',
      node: <CountUp value={student_count} duration={360} />,
    },
    {
      label: 'Questions',
      node: <CountUp value={question_count} duration={360} />,
    },
    {
      label: 'Completed',
      node: (
        <CountUp
          value={completed_students}
          suffix={` of ${student_count}`}
          duration={360}
        />
      ),
    },
    {
      label: 'Class average',
      node: hasAverage ? (
        <CountUp value={averagePct} suffix="%" duration={380} />
      ) : (
        '—'
      ),
    },
  ]

  return (
    <section aria-label="Class overview">
      <dl className="grid grid-cols-2 sm:grid-cols-4 border-y border-border py-5 m-0">
        {stats.map((stat, idx) => (
          <div
            key={stat.label}
            className={`px-4 first:pl-0 last:pr-0 py-1 flex flex-col-reverse border-border ${
              idx < 3 ? 'sm:border-r' : ''
            } ${idx % 2 === 0 ? 'border-r' : ''} ${
              idx >= 2 ? 'border-t sm:border-t-0 mt-3 pt-4 sm:mt-0 sm:pt-1' : ''
            }`}
          >
            <dt className="text-xs font-medium mt-1 text-slate">
              {stat.label}
            </dt>
            <dd className="font-display text-2xl sm:text-3xl font-medium tracking-tight m-0 leading-tight text-ink tabular-nums">
              {stat.node}
            </dd>
          </div>
        ))}
      </dl>

      {attentionCount > 0 && (
        <p className="mt-3 text-sm font-medium text-amber-dark tabular-nums">
          {attentionCount}{' '}
          {attentionCount === 1 ? 'student needs' : 'students need'} attention
        </p>
      )}
    </section>
  )
}
