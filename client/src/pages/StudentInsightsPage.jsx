/**
 * StudentInsightsPage — individual student insights view for teachers.
 *
 * Route: /class/:classId/insights/students/:studentId
 */
import { useState, useMemo, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import BackLink from '../components/common/BackLink.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import SegmentedControl from '../components/common/SegmentedControl.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import StudentSummaryHeader from '../components/insights/StudentSummaryHeader.jsx'
import PendingAnalysisNotice from '../components/insights/PendingAnalysisNotice.jsx'
import TopicBreakdownRow from '../components/insights/TopicBreakdownRow.jsx'
import AnswerReviewCard from '../components/insights/AnswerReviewCard.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { getStudentDetail, retryFailedAnalyses } from '../services/insightsApi.js'

const EMPTY_LIST = []
const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'needs_work', label: 'Needs work' },
]

export default function StudentInsightsPage() {
  const { classId, studentId } = useParams()

  const loadStudentFn = useCallback(
    () => getStudentDetail({ classId, studentId }),
    [classId, studentId]
  )
  const { data, loading, error, status, reload: loadStudent } = useAsync(loadStudentFn)

  const [filter, setFilter] = useState('all')
  const [announcement, setAnnouncement] = useState('')

  const notFound = status === 404
  const topics = data?.topics ?? EMPTY_LIST
  const answers = data?.answers ?? EMPTY_LIST
  const pendingCount = Math.max(
    0,
    (data?.summary?.answered_count ?? 0) - (data?.summary?.analysed_count ?? 0)
  )

  const handleRetryAnalysis = useCallback(
    () => retryFailedAnalyses({ classId }),
    [classId]
  )

  const filteredAnswers = useMemo(() => {
    if (filter === 'needs_work') {
      return answers.filter(a => a.analysed && a.is_correct === false)
    }
    return answers
  }, [answers, filter])

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-paper">
      <DashboardNav />

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-8 md:py-12 min-w-0 flex flex-col gap-10">
        {notFound ? (
          <section className="flex flex-col gap-6">
            <div>
              <BackLink to={`/class/${classId}/insights`}>Back to insights</BackLink>
            </div>
            <EmptyState
              heading="We couldn't find that student."
              body={
                <span className="flex flex-col items-center gap-3">
                  They may no longer be enrolled in this class, or the link might be out of date.
                  <Link
                    to={`/class/${classId}/insights`}
                    className="font-medium underline underline-offset-4 text-ink"
                  >
                    Return to class insights
                  </Link>
                </span>
              }
            />
          </section>
        ) : error ? (
          <section className="flex flex-col gap-6">
            <div>
              <BackLink to={`/class/${classId}/insights`}>Back to insights</BackLink>
            </div>
            <ErrorBanner className="flex flex-wrap items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={loadStudent}
                className="text-sm font-semibold underline underline-offset-2 cursor-pointer text-brick"
              >
                Try again
              </button>
            </ErrorBanner>
          </section>
        ) : (
          <>
            <StudentSummaryHeader
              classId={classId}
              student={data?.student}
              summary={data?.summary}
              loading={loading}
            />

            {!loading && pendingCount > 0 && (
              <PendingAnalysisNotice count={pendingCount} onRetryAnalysis={handleRetryAnalysis} />
            )}

            <section aria-label="Performance by topic">
              <h2 className="font-display text-xl font-medium mb-4 text-ink">
                By topic
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border border-border bg-surface overflow-hidden"
                  aria-busy="true"
                >
                  {[0, 1, 2, 3, 4].map(idx => (
                    <div
                      key={idx}
                      className="py-3.5 px-4 flex items-center gap-4 border-b border-border-subtle last:border-b-0"
                    >
                      <SkeletonBlock width="140px" height="16px" radius="0.25rem" />
                      <div className="flex-1">
                        <SkeletonBlock width="100%" height="8px" radius="9999px" />
                      </div>
                      <SkeletonBlock width="40px" height="14px" radius="0.25rem" />
                      <SkeletonBlock width="76px" height="22px" radius="9999px" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-surface overflow-hidden">
                  {topics.map(topic => (
                    <TopicBreakdownRow key={topic.key} classId={classId} topic={topic} />
                  ))}
                </div>
              )}
            </section>

            <section aria-label="Student answers">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                <h2 className="font-display text-xl font-medium text-ink">
                  Answers
                </h2>

                <div className="self-start sm:self-auto">
                  <SegmentedControl
                    options={FILTER_OPTIONS}
                    value={filter}
                    onChange={setFilter}
                    ariaLabel="Filter answers"
                    disabled={loading}
                  />
                </div>
              </div>

              {loading ? (
                <div className="flex flex-col gap-3" aria-busy="true">
                  {[0, 1, 2, 3].map(idx => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-border bg-surface px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex-1 flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <SkeletonBlock width="96px" height="20px" radius="0.25rem" />
                          <SkeletonBlock width="84px" height="14px" radius="0.25rem" />
                        </div>
                        <SkeletonBlock width="80%" height="16px" radius="0.25rem" />
                      </div>
                      <SkeletonBlock width="88px" height="22px" radius="9999px" />
                    </div>
                  ))}
                </div>
              ) : answers.length === 0 ? (
                <EmptyState
                  heading="No answers yet."
                  body="Once this student submits a quiz, each answer and its diagnostic review will appear here."
                />
              ) : filteredAnswers.length === 0 ? (
                <div className="rounded-2xl border border-border bg-surface px-6 py-8 text-sm text-charcoal">
                  No answers flagged as needing work right now.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredAnswers.map(answer => (
                    <AnswerReviewCard
                      key={`${answer.question_id}-${answer.submitted_at}`}
                      answer={answer}
                      onToggleAnnounce={setAnnouncement}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
