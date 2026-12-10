/**
 * ClassInsightsPage — class-level insights experience for teachers.
 *
 * Route: /class/:classId/insights
 * Uses the combined GET /insights/:classId/dashboard endpoint so overview and
 * heatmap are served from a single backend dataset load.
 */
import { useCallback } from 'react'
import { useParams } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import InsightsSummaryStrip from '../components/insights/InsightsSummaryStrip.jsx'
import PendingAnalysisNotice from '../components/insights/PendingAnalysisNotice.jsx'
import GapHeatmap from '../components/insights/GapHeatmap.jsx'
import ReportPanel from '../components/insights/ReportPanel.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { getDashboard, generateReport, retryFailedAnalyses } from '../services/insightsApi.js'

export default function ClassInsightsPage() {
  const { classId } = useParams()

  const loadDashboard = useCallback(() => getDashboard({ classId }), [classId])
  const { data, loading, error, reload } = useAsync(loadDashboard)

  const handleGenerateReport = useCallback(
    targetClassId => generateReport({ classId: targetClassId }),
    []
  )

  const handleRetryAnalysis = useCallback(
    () => retryFailedAnalyses({ classId }),
    [classId]
  )

  const overview = data?.overview ?? null
  const heatmap = data?.heatmap ?? null
  const pendingCount = overview?.pending_analysis_count ?? heatmap?.pending_analysis_count ?? 0

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-8 md:py-12 min-w-0 flex flex-col gap-10">
        <header className="flex flex-col gap-3">
          <div>
            <BackLink to={`/class/${classId}`}>Back to class</BackLink>
          </div>

          {loading ? (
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
          loading={loading}
          error={error}
          onRetry={reload}
        />

        {pendingCount > 0 && (
          <PendingAnalysisNotice count={pendingCount} onRetryAnalysis={handleRetryAnalysis} />
        )}

        <GapHeatmap
          classId={classId}
          heatmap={heatmap}
          loading={loading}
          error={error}
          onRetry={reload}
        />

        <ReportPanel
          classId={classId}
          onGenerate={handleGenerateReport}
          studentCount={overview?.students_with_submissions ?? overview?.student_count}
        />
      </main>
    </div>
  )
}
