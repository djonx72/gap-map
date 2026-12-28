/**
 * ClassInsightsPage — class-level insights experience for teachers.
 *
 * Route: /class/:classId/insights?quizId=...&groupBy=topic|concept&focus=...
 * Loads overview and heatmap independently so filter changes show independent
 * loading states, and loads the class roster once to populate the quiz filter.
 */
import { useState, useEffect, useCallback } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import BackLink from '../components/common/BackLink.jsx'
import SegmentedControl from '../components/common/SegmentedControl.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import InsightsSummaryStrip from '../components/insights/InsightsSummaryStrip.jsx'
import PendingAnalysisNotice from '../components/insights/PendingAnalysisNotice.jsx'
import GapHeatmap from '../components/insights/GapHeatmap.jsx'
import ReportPanel from '../components/insights/ReportPanel.jsx'
import GrowBar from '../components/insights/GrowBar.jsx'
import ConceptSuggestionReviewPanel from '../components/insights/ConceptSuggestionReviewPanel.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import {
  getOverview,
  getHeatmap,
  getRoster,
  getLatestReport,
  generateReport,
  retryFailedAnalyses,
} from '../services/insightsApi.js'

const GROUP_OPTIONS = [
  { id: 'topic', label: 'Topics' },
  { id: 'concept', label: 'Concepts' },
]

const VALID_ATTEMPTS = new Set(['latest', 'first', 'best'])

function formatAttentionReasons(student) {
  const parts = []
  const reasons = Array.isArray(student?.reasons) ? student.reasons : []

  if (
    reasons.includes('low_average') &&
    student?.average_accuracy !== null &&
    student?.average_accuracy !== undefined
  ) {
    parts.push(`Average ${Math.round(student.average_accuracy * 100)}%`)
  }

  if (reasons.includes('overdue_quiz') && Array.isArray(student?.overdue_quizzes)) {
    for (const q of student.overdue_quizzes) {
      if (q?.title) {
        parts.push(`Quiz '${q.title}' overdue`)
      }
    }
  }

  return parts.join(' · ')
}

export default function ClassInsightsPage() {
  const { classId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()

  const quizId = (searchParams.get('quizId') ?? '').trim()
  const groupBy = searchParams.get('groupBy') === 'concept' ? 'concept' : 'topic'
  const rawAttempt = (searchParams.get('attempt') ?? '').trim()
  const attempt = VALID_ATTEMPTS.has(rawAttempt) ? rawAttempt : 'latest'
  const focusKey = (searchParams.get('focus') ?? '').trim()

  const loadRoster = useCallback(() => getRoster({ classId }), [classId])
  const { data: roster, loading: rosterLoading } = useAsync(loadRoster)

  const loadOverview = useCallback(
    () => getOverview({ classId, quizId: quizId || undefined, groupBy, attempt }),
    [classId, quizId, groupBy, attempt]
  )
  const {
    data: overview,
    loading: overviewLoading,
    error: overviewError,
    reload: reloadOverview,
  } = useAsync(loadOverview)

  const loadHeatmap = useCallback(
    () => getHeatmap({ classId, quizId: quizId || undefined, groupBy, attempt }),
    [classId, quizId, groupBy, attempt]
  )
  const {
    data: heatmap,
    loading: heatmapLoading,
    error: heatmapError,
    reload: reloadHeatmap,
  } = useAsync(loadHeatmap)

  // Determine whether concept-mode heatmap has at least one column
  const [hasConceptColumns, setHasConceptColumns] = useState(false)

  useEffect(() => {
    if (groupBy === 'concept') {
      if (!heatmapLoading && heatmap) {
        setHasConceptColumns((heatmap.topics?.length ?? 0) > 0)
      }
      return
    }

    let cancelled = false
    getHeatmap({ classId, quizId: quizId || undefined, groupBy: 'concept', attempt })
      .then((res) => {
        if (!cancelled) {
          setHasConceptColumns((res?.topics?.length ?? 0) > 0)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasConceptColumns(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [classId, quizId, groupBy, attempt, heatmap, heatmapLoading])

  const updateFilterParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams)
      next.delete('focus')
      if ('quizId' in patch) {
        if (patch.quizId) next.set('quizId', patch.quizId)
        else next.delete('quizId')
      }
      if ('groupBy' in patch) {
        if (patch.groupBy && patch.groupBy !== 'topic') next.set('groupBy', patch.groupBy)
        else next.delete('groupBy')
      }
      if ('attempt' in patch) {
        if (patch.attempt && patch.attempt !== 'latest') next.set('attempt', patch.attempt)
        else next.delete('attempt')
      }
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const handleFocusColumn = useCallback(
    (key) => {
      const next = new URLSearchParams(searchParams)
      next.set('focus', key)
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const handleLoadLatestReport = useCallback(
    (targetClassId) =>
      getLatestReport({
        classId: targetClassId,
        quizId: quizId || undefined,
        groupBy,
        attempt,
      }),
    [quizId, groupBy, attempt]
  )

  const handleGenerateReport = useCallback(
    (targetClassId) =>
      generateReport({
        classId: targetClassId,
        quizId: quizId || undefined,
        groupBy,
        attempt,
      }),
    [quizId, groupBy, attempt]
  )

  const handleRetryAnalysis = useCallback(
    () => retryFailedAnalyses({ classId }),
    [classId]
  )

  const quizzes = Array.isArray(roster?.quizzes) ? roster.quizzes : []
  const topGaps = Array.isArray(overview?.top_gaps) ? overview.top_gaps : []
  const needsAttention = Array.isArray(overview?.needs_attention) ? overview.needs_attention : []
  const pendingCount = overview?.pending_analysis_count ?? heatmap?.pending_analysis_count ?? 0

  // Determine specific overview empty state when applicable
  let overviewEmptyState = null
  if (!overviewLoading && !overviewError && overview) {
    if ((overview.student_count ?? 0) === 0) {
      overviewEmptyState = {
        heading: 'No students have joined this class yet.',
        body: 'Share your class code so students can join and start completing quizzes.',
      }
    } else if (!rosterLoading && roster && quizzes.length === 0) {
      overviewEmptyState = {
        heading: 'No quizzes published yet.',
        body: 'Publish a quiz from your class dashboard to start collecting diagnostic insights.',
      }
    } else if ((overview.students_with_submissions ?? 0) === 0) {
      overviewEmptyState = {
        heading: 'No submissions yet.',
        body: 'Once students submit their answers, top gaps and students needing attention will appear here.',
      }
    }
  }

  const heatmapFilterControls = (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="insights-quiz-filter" className="text-xs font-medium text-slate">
            Quiz:
          </label>
          <select
            id="insights-quiz-filter"
            aria-label="Filter by quiz"
            value={quizId}
            onChange={(e) => updateFilterParams({ quizId: e.target.value })}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border-input bg-surface text-charcoal outline-none focus:border-amber"
          >
            <option value="">All quizzes</option>
            {quizzes.map((q) => (
              <option key={q.quiz_id} value={q.quiz_id}>
                {q.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="insights-attempt-filter" className="text-xs font-medium text-slate">
            Attempt:
          </label>
          <select
            id="insights-attempt-filter"
            aria-label="Filter by attempt mode"
            value={attempt}
            onChange={(e) => updateFilterParams({ attempt: e.target.value })}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border-input bg-surface text-charcoal outline-none focus:border-amber"
          >
            <option value="latest">Latest</option>
            <option value="first">First</option>
            <option value="best">Best</option>
          </select>
        </div>

        {hasConceptColumns ? (
          <SegmentedControl
            options={GROUP_OPTIONS}
            value={groupBy}
            onChange={(val) => updateFilterParams({ groupBy: val })}
            ariaLabel="Group mastery by"
            disabled={heatmapLoading}
          />
        ) : (
          <p className="text-xs text-slate">
            Concept view appears once your class subject has a concept list
          </p>
        )}
      </div>
    </div>
  )

  useDocumentTitle(
    overview?.class?.name ? `${overview.class.name} · Class insights` : 'Class insights'
  )

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-8 md:py-12 min-w-0 flex flex-col gap-10">
        <header className="flex flex-col gap-3">
          <div>
            <BackLink to={`/class/${classId}`}>Back to class</BackLink>
          </div>

          {overviewLoading ? (
            <div className="flex flex-col gap-2">
              <SkeletonBlock width="220px" height="36px" radius="0.375rem" />
              <SkeletonBlock width="120px" height="18px" radius="0.25rem" />
            </div>
          ) : (
            <div>
              <h1 className="font-display text-3xl md:text-4xl font-semibold leading-tight text-ink">
                {overview?.class?.name ?? 'Class insights'}
              </h1>
              {overview?.class?.subject && (
                <p className="text-sm font-medium mt-1 text-slate">
                  {overview.class.subject}
                </p>
              )}
            </div>
          )}
        </header>

        <InsightsSummaryStrip
          overview={overview}
          loading={overviewLoading}
          error={overviewError}
          onRetry={reloadOverview}
        />

        {pendingCount > 0 && (
          <PendingAnalysisNotice
            count={pendingCount}
            onRetryAnalysis={handleRetryAnalysis}
            healthHref={`/class/${classId}#system-health`}
          />
        )}

        <ConceptSuggestionReviewPanel classId={classId} />

        {overviewEmptyState ? (
          <EmptyState heading={overviewEmptyState.heading} body={overviewEmptyState.body} />
        ) : (
          (topGaps.length > 0 || needsAttention.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {topGaps.length > 0 && (
                <section
                  aria-label="Top gaps"
                  className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4"
                >
                  <h2 className="font-display text-lg font-medium text-ink">
                    Top gaps
                  </h2>
                  <ul className="flex flex-col divide-y divide-border-subtle list-none m-0 p-0">
                    {topGaps.map((gap) => {
                      const hasAcc = gap.accuracy !== null && gap.accuracy !== undefined
                      const pctNum = hasAcc ? Math.round(gap.accuracy * 100) : 0
                      const pct = hasAcc ? `${pctNum}%` : '—'
                      return (
                        <li key={gap.key} className="py-3 first:pt-0 last:pb-0">
                          <button
                            type="button"
                            onClick={() => handleFocusColumn(gap.key)}
                            className="press w-full text-left flex flex-col gap-2 group cursor-pointer bg-transparent border-0 p-0"
                          >
                            <div className="flex items-center justify-between gap-4 w-full">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-ink group-hover:underline underline-offset-4 truncate">
                                  {gap.label}
                                </p>
                                <p className="text-xs text-slate mt-0.5 tabular-nums">
                                  {gap.students_struggling} of {overview?.student_count ?? 0} students struggling
                                </p>
                              </div>
                              <span className="text-sm font-semibold tabular-nums text-brick shrink-0">
                                {pct}
                              </span>
                            </div>
                            {hasAcc && (
                              <GrowBar
                                ratio={pctNum / 100}
                                fillClass={pctNum < 50 ? 'bg-brick' : 'bg-amber'}
                                heightClass="h-1.5"
                              />
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}

              {needsAttention.length > 0 && (
                <section
                  aria-label="Needs attention"
                  className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4"
                >
                  <h2 className="font-display text-lg font-medium text-ink">
                    Needs attention
                  </h2>
                  <ul className="stagger flex flex-col divide-y divide-border-subtle list-none m-0 p-0">
                    {needsAttention.map((student, idx) => {
                      const reasonText = formatAttentionReasons(student)
                      const studentParams = new URLSearchParams()
                      if (groupBy !== 'topic') studentParams.set('groupBy', groupBy)
                      if (quizId) studentParams.set('quizId', quizId)
                      const qs = studentParams.toString()

                      const item = (
                        <li key={student.id} className="py-3 first:pt-0 last:pb-0">
                          <Link
                            to={`/class/${classId}/insights/students/${student.id}${qs ? `?${qs}` : ''}`}
                            className="text-sm font-medium text-ink hover:underline underline-offset-4"
                          >
                            {student.full_name}
                          </Link>
                          {reasonText && (
                            <p className="text-xs text-slate mt-0.5">
                              {reasonText}
                            </p>
                          )}
                        </li>
                      )
                      return idx < 12 ? (
                        <Reveal as="li" key={student.id} index={idx} className="py-3 first:pt-0 last:pb-0">
                          <Link
                            to={`/class/${classId}/insights/students/${student.id}${qs ? `?${qs}` : ''}`}
                            className="text-sm font-medium text-ink hover:underline underline-offset-4"
                          >
                            {student.full_name}
                          </Link>
                          {reasonText && (
                            <p className="text-xs text-slate mt-0.5">
                              {reasonText}
                            </p>
                          )}
                        </Reveal>
                      ) : (
                        item
                      )
                    })}
                  </ul>
                </section>
              )}
            </div>
          )
        )}

        <GapHeatmap
          classId={classId}
          heatmap={heatmap}
          loading={heatmapLoading}
          error={heatmapError}
          onRetry={reloadHeatmap}
          groupBy={groupBy}
          quizId={quizId}
          focusKey={focusKey}
          controls={heatmapFilterControls}
        />

        <ReportPanel
          classId={classId}
          quizId={quizId}
          groupBy={groupBy}
          attempt={attempt}
          onLoadLatest={handleLoadLatestReport}
          onGenerate={handleGenerateReport}
          studentCount={overview?.students_with_submissions ?? overview?.student_count}
        />
      </main>
    </div>
  )
}
