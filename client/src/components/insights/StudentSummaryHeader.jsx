/**
 * StudentSummaryHeader — top header for StudentInsightsPage.
 */
import BackLink from '../common/BackLink.jsx'
import SkeletonBlock from '../common/SkeletonBlock.jsx'

export default function StudentSummaryHeader({ classId, student, summary, loading = false }) {
  const answeredCount = summary?.answered_count ?? 0
  const analysedCount = summary?.analysed_count ?? 0
  const accuracy = summary?.accuracy ?? null
  const pendingCount = Math.max(0, answeredCount - analysedCount)

  const summaryLine =
    answeredCount === 0
      ? 'No answers submitted yet'
      : accuracy !== null && accuracy !== undefined
        ? `${answeredCount} answered · ${Math.round(accuracy * 100)}% correct`
        : `${answeredCount} answered · —`

  return (
    <header className="flex flex-col gap-3">
      <div>
        <BackLink to={`/class/${classId}/insights`}>Back to insights</BackLink>
      </div>

      {loading ? (
        <div className="flex flex-col gap-2">
          <SkeletonBlock width="240px" height="38px" radius="0.375rem" />
          <SkeletonBlock width="190px" height="18px" radius="0.25rem" />
        </div>
      ) : (
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-semibold leading-tight text-ink">
            {student?.full_name ?? 'Student'}
          </h1>

          <p className="text-sm font-medium mt-1.5 text-charcoal">
            {summaryLine}
          </p>

          {pendingCount > 0 && (
            <p className="text-xs mt-1 text-slate">
              {pendingCount} {pendingCount === 1 ? 'answer is' : 'answers are'} awaiting analysis.
            </p>
          )}
        </div>
      )}
    </header>
  )
}
