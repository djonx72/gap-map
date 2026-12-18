/**
 * TopicInsightsPage — topic-level insights view for teachers.
 *
 * Route: /class/:classId/insights/topic?key=...
 */
import { useCallback } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import BackLink from '../components/common/BackLink.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import TopicSummaryHeader from '../components/insights/TopicSummaryHeader.jsx'
import CommonGapsList from '../components/insights/CommonGapsList.jsx'
import StudentTopicRow from '../components/insights/StudentTopicRow.jsx'
import QuestionPerformanceRow from '../components/insights/QuestionPerformanceRow.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getTopicDetail } from '../services/insightsApi.js'

const EMPTY_LIST = []

export default function TopicInsightsPage() {
  const { classId } = useParams()
  const [searchParams] = useSearchParams()
  const topicKey = (searchParams.get('key') ?? '').trim()
  const groupBy = searchParams.get('groupBy') === 'concept' ? 'concept' : 'topic'
  const quizId = (searchParams.get('quizId') ?? '').trim()

  const loadTopicFn = useCallback(
    () => getTopicDetail({ classId, key: topicKey, quizId: quizId || undefined, groupBy }),
    [classId, topicKey, quizId, groupBy]
  )
  const { data, loading, error, status, reload: loadTopic } = useAsync(loadTopicFn, {
    enabled: Boolean(topicKey),
  })

  const notFound = !topicKey || status === 404
  const commonGaps = data?.common_gaps ?? EMPTY_LIST
  const students = data?.students ?? EMPTY_LIST
  const questions = data?.questions ?? EMPTY_LIST
  const buildsOn = Array.isArray(data?.builds_on) ? data.builds_on : EMPTY_LIST
  const isConceptMode = (data?.group_by ?? groupBy) === 'concept'
  useDocumentTitle(
    data?.topic?.label ? `${data.topic.label} · Topic insights` : 'Topic insights'
  )

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-8 md:py-12 min-w-0 flex flex-col gap-10">
        {notFound ? (
          <section className="flex flex-col gap-6">
            <div>
              <BackLink to={`/class/${classId}/insights`}>Back to insights</BackLink>
            </div>
            <EmptyState
              heading="We couldn't find that topic."
              body={
                <span className="flex flex-col items-center gap-3">
                  There are no questions recorded under this topic in your class.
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
                onClick={loadTopic}
                className="text-sm font-semibold underline underline-offset-2 cursor-pointer text-brick"
              >
                Try again
              </button>
            </ErrorBanner>
          </section>
        ) : (
          <>
            <TopicSummaryHeader
              classId={classId}
              topic={data?.topic}
              summary={data?.summary}
              loading={loading}
            />

            {!loading && isConceptMode && buildsOn.length > 0 && (
              <p className="-mt-6 text-sm text-slate">
                Builds on: {buildsOn.join(', ')}
              </p>
            )}

            <section aria-label="Where students are going wrong">
              <h2 className="font-display text-xl font-medium mb-4 text-ink">
                Where students are going wrong
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border border-border bg-surface overflow-hidden"
                  aria-busy="true"
                >
                  {[0, 1, 2].map(idx => (
                    <div
                      key={idx}
                      className="px-5 py-4 border-b border-border-subtle last:border-b-0 flex flex-col gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <SkeletonBlock width="70%" height="16px" radius="0.25rem" />
                        <SkeletonBlock width="64px" height="14px" radius="0.25rem" />
                      </div>
                      <SkeletonBlock width="100%" height="6px" radius="9999px" />
                    </div>
                  ))}
                </div>
              ) : (
                <CommonGapsList gaps={commonGaps} />
              )}
            </section>

            <section aria-label="Students on this topic">
              <h2 className="font-display text-xl font-medium mb-4 text-ink">
                Students
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border border-border bg-surface overflow-hidden"
                  aria-busy="true"
                >
                  {[0, 1, 2, 3, 4, 5].map(idx => (
                    <div
                      key={idx}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 border-b border-border-subtle last:border-b-0"
                    >
                      <SkeletonBlock width="140px" height="16px" radius="0.25rem" />
                      <div className="flex items-center gap-3">
                        <SkeletonBlock width="36px" height="14px" radius="0.25rem" />
                        <SkeletonBlock width="76px" height="22px" radius="9999px" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : students.length === 0 ? (
                <EmptyState
                  heading="No students have joined this class yet."
                  body="Once students join and answer questions on this topic, their results will appear here."
                />
              ) : (
                <div className="stagger rounded-2xl border border-border bg-surface overflow-hidden">
                  {students.map((student, idx) =>
                    idx < 12 ? (
                      <Reveal key={student.id} index={idx}>
                        <StudentTopicRow classId={classId} student={student} />
                      </Reveal>
                    ) : (
                      <StudentTopicRow key={student.id} classId={classId} student={student} />
                    )
                  )}
                </div>
              )}
            </section>

            <section aria-label="Questions on this topic">
              <h2 className="font-display text-xl font-medium mb-4 text-ink">
                Questions on this topic
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border border-border bg-surface overflow-hidden"
                  aria-busy="true"
                >
                  {[0, 1, 2].map(idx => (
                    <div
                      key={idx}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle last:border-b-0"
                    >
                      <div className="flex-1 flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <SkeletonBlock width="96px" height="20px" radius="0.25rem" />
                          <SkeletonBlock width="60px" height="20px" radius="0.25rem" />
                        </div>
                        <SkeletonBlock width="78%" height="16px" radius="0.25rem" />
                      </div>
                      <SkeletonBlock width="120px" height="14px" radius="0.25rem" />
                    </div>
                  ))}
                </div>
              ) : questions.length === 0 ? (
                <EmptyState
                  heading="No questions in this topic yet."
                  body="Add questions tagged with this topic to track how students perform on each one."
                />
              ) : (
                <div className="rounded-2xl border border-border bg-surface overflow-hidden">
                  {questions.map(question => (
                    <QuestionPerformanceRow key={question.id} question={question} />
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
