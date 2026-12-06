/**
 * ClassInsightsPage — class-level insights experience for teachers.
 *
 * Route: /class/:classId/insights
 * Displays:
 *  - DashboardNav
 *  - Header: "Back to class" text link, class name (Fraunces), subject (slate)
 *  - InsightsSummaryStrip
 *  - PendingAnalysisNotice (when pending_analysis_count > 0)
 *  - GapHeatmap (student × topic mastery table)
 *  - ReportPanel (one-click AI class report)
 */
import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import InsightsSummaryStrip from '../components/insights/InsightsSummaryStrip.jsx'
import PendingAnalysisNotice from '../components/insights/PendingAnalysisNotice.jsx'
import GapHeatmap from '../components/insights/GapHeatmap.jsx'
import ReportPanel from '../components/insights/ReportPanel.jsx'
import supabase from '../lib/supabaseClient.js'
import { useAuth } from '../context/AuthContext.jsx'
import {
  getOverview,
  getHeatmap,
  generateReport,
} from '../services/insightsApi.js'

export default function ClassInsightsPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const { profile, logout } = useAuth()

  const [overview, setOverview] = useState(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [overviewError, setOverviewError] = useState(null)

  const [heatmap, setHeatmap] = useState(null)
  const [heatmapLoading, setHeatmapLoading] = useState(true)
  const [heatmapError, setHeatmapError] = useState(null)

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true)
    setOverviewError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

      const data = await getOverview({ accessToken: session.access_token, classId })
      setOverview(data)
    } catch (err) {
      setOverviewError(err?.message || 'Could not load class overview.')
    } finally {
      setOverviewLoading(false)
    }
  }, [classId])

  const loadHeatmap = useCallback(async () => {
    setHeatmapLoading(true)
    setHeatmapError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

      const data = await getHeatmap({ accessToken: session.access_token, classId })
      setHeatmap(data)
    } catch (err) {
      setHeatmapError(err?.message || 'Could not load the topic mastery heatmap.')
    } finally {
      setHeatmapLoading(false)
    }
  }, [classId])

  const handleGenerateReport = useCallback(async targetClassId => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

    return generateReport({ accessToken: session.access_token, classId: targetClassId })
  }, [])

  useEffect(() => {
    let active = true

    const runOverview = async () => {
      setOverviewLoading(true)
      setOverviewError(null)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

        const data = await getOverview({ accessToken: session.access_token, classId })
        if (active) setOverview(data)
      } catch (err) {
        if (active) setOverviewError(err?.message || 'Could not load class overview.')
      } finally {
        if (active) setOverviewLoading(false)
      }
    }

    const runHeatmap = async () => {
      setHeatmapLoading(true)
      setHeatmapError(null)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

        const data = await getHeatmap({ accessToken: session.access_token, classId })
        if (active) setHeatmap(data)
      } catch (err) {
        if (active) setHeatmapError(err?.message || 'Could not load the topic mastery heatmap.')
      } finally {
        if (active) setHeatmapLoading(false)
      }
    }

    runOverview()
    runHeatmap()

    return () => {
      active = false
    }
  }, [classId])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  const userName = profile?.full_name ?? 'Teacher'
  const userRole = profile?.role ?? 'teacher'
  const pendingCount = overview?.pending_analysis_count ?? heatmap?.pending_analysis_count ?? 0

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ backgroundColor: '#F6F5F1' }}
    >
      <DashboardNav userName={userName} role={userRole} onLogout={handleLogout} />

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-8 md:py-12 min-w-0 flex flex-col gap-10">
        {/* Page Header */}
        <header className="flex flex-col gap-3">
          <div>
            <Link
              to={`/class/${classId}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium transition-colors duration-150"
              style={{ color: '#8A94A6' }}
              onMouseEnter={e => { e.currentTarget.style.color = '#16293B' }}
              onMouseLeave={e => { e.currentTarget.style.color = '#8A94A6' }}
            >
              <span aria-hidden="true">←</span>
              Back to class
            </Link>
          </div>

          {overviewLoading ? (
            <div className="flex flex-col gap-2">
              <SkeletonBlock width="220px" height="36px" radius="0.375rem" />
              <SkeletonBlock width="120px" height="18px" radius="0.25rem" />
            </div>
          ) : (
            <div>
              <h1
                className="font-display text-3xl md:text-4xl font-semibold leading-tight"
                style={{ color: '#16293B' }}
              >
                {overview?.class?.name ?? 'Class insights'}
              </h1>
              {overview?.class?.subject && (
                <p className="text-sm font-medium mt-1" style={{ color: '#8A94A6' }}>
                  {overview.class.subject}
                </p>
              )}
            </div>
          )}
        </header>

        {/* Summary Strip */}
        <InsightsSummaryStrip
          overview={overview}
          loading={overviewLoading}
          error={overviewError}
          onRetry={loadOverview}
        />

        {/* Pending Analysis Notice (only when pending_analysis_count > 0) */}
        {pendingCount > 0 && (
          <PendingAnalysisNotice count={pendingCount} />
        )}

        {/* Gap Heatmap */}
        <GapHeatmap
          classId={classId}
          heatmap={heatmap}
          loading={heatmapLoading}
          error={heatmapError}
          onRetry={loadHeatmap}
        />

        {/* Class Report */}
        <ReportPanel
          classId={classId}
          onGenerate={handleGenerateReport}
          studentCount={overview?.students_with_submissions ?? overview?.student_count}
        />
      </main>
    </div>
  )
}
