/**
 * InsightsSummaryStrip — one calm horizontal strip of four class figures
 * in Fraunces with small Inter labels beneath, separated by thin vertical hairlines.
 *
 * Props:
 *  - overview: overview object from insights API/mock (or null)
 *  - loading: boolean
 *  - error: string | null
 *  - onRetry: () => void
 */
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'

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
              className="text-sm font-semibold underline underline-offset-2 cursor-pointer"
              style={{ color: '#C0463E' }}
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
        <div
          className="grid grid-cols-2 sm:grid-cols-4 border-y py-5"
          style={{ borderColor: '#E2DED8' }}
        >
          {[0, 1, 2, 3].map(idx => (
            <div
              key={idx}
              className={`px-4 first:pl-0 last:pr-0 py-1 ${
                idx < 3 ? 'sm:border-r' : ''
              } ${idx % 2 === 0 ? 'border-r sm:border-r' : ''} ${
                idx >= 2 ? 'border-t sm:border-t-0 mt-3 pt-4 sm:mt-0 sm:pt-1' : ''
              }`}
              style={{ borderColor: '#E2DED8' }}
            >
              <SkeletonBlock width="72px" height="32px" radius="0.375rem" className="mb-2" />
              <SkeletonBlock width="84px" height="14px" radius="0.25rem" />
            </div>
          ))}
        </div>
        <div className="mt-3 h-5">
          <SkeletonBlock width="180px" height="16px" radius="0.25rem" />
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
  } = overview

  const averageDisplay =
    class_accuracy !== null && class_accuracy !== undefined
      ? `${Math.round(class_accuracy * 100)}%`
      : '—'

  const stats = [
    { label: 'Students', value: String(student_count) },
    { label: 'Questions', value: String(question_count) },
    { label: 'Completed', value: `${completed_students} of ${student_count}` },
    { label: 'Class average', value: averageDisplay },
  ]

  return (
    <section aria-label="Class overview">
      <dl
        className="grid grid-cols-2 sm:grid-cols-4 border-y py-5 m-0"
        style={{ borderColor: '#E2DED8' }}
      >
        {stats.map((stat, idx) => (
          <div
            key={stat.label}
            className={`px-4 first:pl-0 last:pr-0 py-1 flex flex-col-reverse ${
              idx < 3 ? 'sm:border-r' : ''
            } ${idx % 2 === 0 ? 'border-r' : ''} ${
              idx >= 2 ? 'border-t sm:border-t-0 mt-3 pt-4 sm:mt-0 sm:pt-1' : ''
            }`}
            style={{ borderColor: '#E2DED8' }}
          >
            <dt className="text-xs font-medium mt-1" style={{ color: '#8A94A6' }}>
              {stat.label}
            </dt>
            <dd
              className="font-display text-2xl sm:text-3xl font-medium tracking-tight m-0 leading-tight"
              style={{ color: '#16293B' }}
            >
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      {students_needing_attention > 0 && (
        <p
          className="mt-3 text-sm font-medium"
          style={{ color: 'color-mix(in srgb, #E2963C 78%, #16293B)' }}
        >
          {students_needing_attention}{' '}
          {students_needing_attention === 1 ? 'student needs' : 'students need'} attention
        </p>
      )}
    </section>
  )
}
