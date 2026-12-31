/**
 * StudentInsightsPage — individual student insights view for teachers.
 *
 * Route: /class/:classId/insights/students/:studentId
 */
import { useState, useMemo, useCallback } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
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
import TeacherProfileTab from '../components/insights/TeacherProfileTab.jsx'
import LineChart from '../components/charts/LineChart.jsx'
import AnimatedTabs from '../components/motion/AnimatedTabs.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getStudentDetail, retryFailedAnalyses } from '../services/insightsApi.js'
import { getStudentTrajectory } from '../services/trajectoryApi.js'

const EMPTY_LIST = []
const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'needs_work', label: 'Needs work' },
]

const PAGE_TAB_OPTIONS = [
  { id: 'details', label: 'Details', buttonId: 'student-tab-details', panelId: 'student-panel-details' },
  { id: 'profile', label: 'Profile', buttonId: 'student-tab-profile', panelId: 'student-panel-profile' },
  { id: 'progress', label: 'Progress', buttonId: 'student-tab-progress', panelId: 'student-panel-progress' },
]

function TeacherProgressTab({ classId, studentId }) {
  const loadTrajectory = useCallback(
    () => getStudentTrajectory({ classId, studentId }),
    [classId, studentId]
  )
  const { data, loading, error, reload } = useAsync(loadTrajectory)

  if (loading) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <SkeletonBlock index={0} height="180px" radius="1rem" />
      </div>
    )
  }

  if (error) {
    return (
      <ErrorBanner className="flex flex-wrap items-center justify-between gap-3">
        <span>{error}</span>
        <button type="button" onClick={reload} className="text-sm font-semibold underline cursor-pointer text-brick bg-transparent border-0 p-0">
          Try again
        </button>
      </ErrorBanner>
    )
  }

  const concepts = Array.isArray(data?.concepts) ? data.concepts : []

  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs text-slate">
        Based on quizzes and diagnostics in this class only. Practice activity is not included.
      </p>
      {concepts.length === 0 ? (
        <EmptyState
          heading="Not enough data yet"
          body="Once this student has multiple quiz or follow-up measurements in this class, their progress charts will appear here."
        />
      ) : (
        concepts.map((c) => (
          <div key={c.concept_id} className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-medium text-ink">{c.name}</h3>
              {c.outcome?.outcome === 'closed' && (
                <span className="text-xs font-medium text-sage-dark">Gap closed</span>
              )}
            </div>
            <LineChart points={c.series ?? []} title={`${c.name} progress`} />
          </div>
        ))
      )}
    </div>
  )
}

function normaliseKey(text) {
  return typeof text === 'string' ? text.trim().replace(/\s+/g, ' ').toLowerCase() : ''
}

const VERDICT_CHIP_STYLES = {
  correct: 'bg-sage-light text-sage-dark border border-sage-border',
  incorrect: 'bg-brick-light text-brick border border-brick/30',
  ungraded: 'bg-muted-surface text-slate border border-border',
}

function formatShortDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function StudentInsightsPage() {
  const { classId, studentId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const filterKey = (searchParams.get('key') ?? '').trim()
  const groupBy = searchParams.get('groupBy') === 'concept' ? 'concept' : 'topic'
  const quizId = (searchParams.get('quizId') ?? '').trim()
  const rawTab = searchParams.get('tab')
  const activeTab = rawTab === 'profile' ? 'profile' : rawTab === 'progress' ? 'progress' : 'details'

  const handleTabChange = useCallback(
    (tabId) => {
      const next = new URLSearchParams(searchParams)
      if (tabId === 'profile' || tabId === 'progress') next.set('tab', tabId)
      else next.delete('tab')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const loadStudentFn = useCallback(
    () => getStudentDetail({ classId, studentId, quizId: quizId || undefined, groupBy }),
    [classId, studentId, quizId, groupBy]
  )
  const { data, loading, error, status, reload: loadStudent } = useAsync(loadStudentFn)

  const [filter, setFilter] = useState('all')
  const [announcement, setAnnouncement] = useState('')

  const notFound = status === 404
  const topics = data?.topics ?? EMPTY_LIST
  const answers = data?.answers ?? EMPTY_LIST
  const diagnostics = Array.isArray(data?.diagnostics) ? data.diagnostics : EMPTY_LIST
  useDocumentTitle(
    data?.student?.full_name ? `${data.student.full_name} · Student insights` : 'Student insights'
  )
  const effectiveGroupBy = data?.group_by ?? groupBy
  const pendingCount = Math.max(
    0,
    (data?.summary?.answered_count ?? 0) - (data?.summary?.analysed_count ?? 0)
  )

  const activeFilterTopic = useMemo(
    () => (filterKey ? topics.find((t) => t.key === filterKey) ?? null : null),
    [filterKey, topics]
  )
  const filterLabel = activeFilterTopic?.label ?? filterKey

  const handleClearKeyFilter = useCallback(() => {
    const next = new URLSearchParams(searchParams)
    next.delete('key')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const handleRetryAnalysis = useCallback(
    () => retryFailedAnalyses({ classId }),
    [classId]
  )

  const filteredAnswers = useMemo(() => {
    let list = answers
    if (filterKey) {
      if (effectiveGroupBy === 'concept') {
        const targetLabel = activeFilterTopic?.label ?? ''
        list = list.filter((a) => targetLabel && a.concept === targetLabel)
      } else {
        const targetNorm = normaliseKey(activeFilterTopic?.label ?? filterKey)
        list = list.filter((a) => normaliseKey(a.topic) === targetNorm)
      }
    }
    if (filter === 'needs_work') {
      return list.filter(a => a.analysed && a.is_correct === false)
    }
    return list
  }, [answers, filter, filterKey, effectiveGroupBy, activeFilterTopic])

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

            <div>
              <AnimatedTabs
                options={PAGE_TAB_OPTIONS}
                value={activeTab}
                onChange={handleTabChange}
                ariaLabel="Student insights view"
                size="md"
              />
            </div>

            {activeTab === 'profile' ? (
              <div role="tabpanel" id="student-panel-profile" aria-labelledby="student-tab-profile">
                <TeacherProfileTab classId={classId} studentId={studentId} />
              </div>
            ) : activeTab === 'progress' ? (
              <div role="tabpanel" id="student-panel-progress" aria-labelledby="student-tab-progress">
                <TeacherProgressTab classId={classId} studentId={studentId} />
              </div>
            ) : (
            <div role="tabpanel" id="student-panel-details" aria-labelledby="student-tab-details" className="flex flex-col gap-10">
            {!loading && pendingCount > 0 && (
              <PendingAnalysisNotice count={pendingCount} onRetryAnalysis={handleRetryAnalysis} />
            )}

            {!loading && diagnostics.length > 0 && (
              <section aria-label="Follow-up findings" className="flex flex-col gap-3">
                <h2 className="font-display text-xl font-medium text-ink">
                  Follow-up findings
                </h2>
                <div className="flex flex-col gap-3">
                  {diagnostics.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-2xl border border-border bg-surface p-5 flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium text-ink">
                          {d.origin_concept}
                          {d.threshold_concept ? ` → ${d.threshold_concept}` : ''}
                        </p>
                        {d.finished_at && (
                          <span className="text-xs text-slate tabular-nums">
                            {formatShortDate(d.finished_at)}
                          </span>
                        )}
                      </div>
                      {Array.isArray(d.path) && d.path.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {d.path.map((step, i) => (
                            <span
                              key={`${d.id}-${i}`}
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                VERDICT_CHIP_STYLES[step.verdict] ?? VERDICT_CHIP_STYLES.ungraded
                              }`}
                            >
                              {step.concept}: {step.verdict}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section aria-label={effectiveGroupBy === 'concept' ? 'Performance by concept' : 'Performance by topic'}>
              <h2 className="font-display text-xl font-medium mb-4 text-ink">
                {effectiveGroupBy === 'concept' ? 'By concept' : 'By topic'}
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
                    <TopicBreakdownRow
                      key={topic.key}
                      classId={classId}
                      topic={topic}
                      groupBy={effectiveGroupBy}
                      quizId={quizId}
                    />
                  ))}
                </div>
              )}
            </section>

            <section aria-label="Student answers">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-display text-xl font-medium text-ink">
                    Answers
                  </h2>
                  {filterKey && (
                    <span className="gm-badge-pop inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-surface border border-border text-charcoal">
                      <span>Showing: {filterLabel}</span>
                      <button
                        type="button"
                        onClick={handleClearKeyFilter}
                        aria-label="Clear filter"
                        className="press ml-0.5 text-slate hover:text-ink cursor-pointer bg-transparent border-0 p-0 leading-none"
                      >
                        &times;
                      </button>
                    </span>
                  )}
                </div>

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
                <div className="stagger flex flex-col gap-3">
                  {filteredAnswers.map((answer, idx) => {
                    const card = (
                      <AnswerReviewCard
                        key={`${answer.question_id}-${answer.submitted_at}`}
                        answer={answer}
                        onToggleAnnounce={setAnnouncement}
                      />
                    )
                    return idx < 12 ? (
                      <Reveal key={`${answer.question_id}-${answer.submitted_at}`} index={idx}>
                        {card}
                      </Reveal>
                    ) : (
                      card
                    )
                  })}
                </div>
              )}
            </section>
            </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
