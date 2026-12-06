/**
 * TopicInsightsPage — topic-level insights view for teachers.
 *
 * Route: /class/:classId/insights/topic?key=...
 * Displays:
 *  - DashboardNav
 *  - TopicSummaryHeader
 *  - "Where students are going wrong" (CommonGapsList)
 *  - "Students" (StudentTopicRows, weakest first)
 *  - "Questions on this topic" (QuestionPerformanceRows)
 */
import { useState, useEffect, useCallback } from 'react'
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import TopicSummaryHeader from '../components/insights/TopicSummaryHeader.jsx'
import CommonGapsList from '../components/insights/CommonGapsList.jsx'
import StudentTopicRow from '../components/insights/StudentTopicRow.jsx'
import QuestionPerformanceRow from '../components/insights/QuestionPerformanceRow.jsx'
import supabase from '../lib/supabaseClient.js'
import { useAuth } from '../context/AuthContext.jsx'
import { getTopicDetail } from '../services/insightsApi.js'

const EMPTY_LIST = []

export default function TopicInsightsPage() {
  const { classId } = useParams()
  const [searchParams] = useSearchParams()
  const topicKey = searchParams.get('key') ?? ''
  const navigate = useNavigate()
  const { profile, logout } = useAuth()

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [notFound, setNotFound] = useState(false)

  const loadTopic = useCallback(async () => {
    if (!topicKey.trim()) {
      setLoading(false)
      setNotFound(true)
      return
    }
    setLoading(true)
    setError(null)
    setNotFound(false)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

      const result = await getTopicDetail({
        accessToken: session.access_token,
        classId,
        key: topicKey,
      })
      setData(result)
    } catch (err) {
      if (err?.status === 404) {
        setNotFound(true)
      } else {
        setError(err?.message || 'Could not load topic insights.')
      }
    } finally {
      setLoading(false)
    }
  }, [classId, topicKey])

  useEffect(() => {
    let active = true

    if (!topicKey.trim()) {
      setLoading(false)
      setError(null)
      setNotFound(true)
      return () => {
        active = false
      }
    }

    const run = async () => {
      setLoading(true)
      setError(null)
      setNotFound(false)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

        const result = await getTopicDetail({
          accessToken: session.access_token,
          classId,
          key: topicKey,
        })
        if (active) setData(result)
      } catch (err) {
        if (!active) return
        if (err?.status === 404) {
          setNotFound(true)
        } else {
          setError(err?.message || 'Could not load topic insights.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    run()

    return () => {
      active = false
    }
  }, [classId, topicKey])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  const userName = profile?.full_name ?? 'Teacher'
  const userRole = profile?.role ?? 'teacher'
  const commonGaps = data?.common_gaps ?? EMPTY_LIST
  const students = data?.students ?? EMPTY_LIST
  const questions = data?.questions ?? EMPTY_LIST

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ backgroundColor: '#F6F5F1' }}
    >
      <DashboardNav userName={userName} role={userRole} onLogout={handleLogout} />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-8 md:py-12 min-w-0 flex flex-col gap-10">
        {notFound ? (
          <section className="flex flex-col gap-6">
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
            <EmptyState
              heading="We couldn't find that topic."
              body={
                <span className="flex flex-col items-center gap-3">
                  There are no questions recorded under this topic in your class.
                  <Link
                    to={`/class/${classId}/insights`}
                    className="font-medium underline underline-offset-4"
                    style={{ color: '#16293B' }}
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
            <ErrorBanner className="flex flex-wrap items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={loadTopic}
                className="text-sm font-semibold underline underline-offset-2 cursor-pointer"
                style={{ color: '#C0463E' }}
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

            {/* Common gaps */}
            <section aria-label="Where students are going wrong">
              <h2
                className="font-display text-xl font-medium mb-4"
                style={{ color: '#16293B' }}
              >
                Where students are going wrong
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
                  aria-busy="true"
                >
                  {[0, 1, 2].map(idx => (
                    <div
                      key={idx}
                      className="px-5 py-4 border-b last:border-b-0 flex flex-col gap-2.5"
                      style={{ borderColor: '#EFECE6' }}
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

            {/* Students */}
            <section aria-label="Students on this topic">
              <h2
                className="font-display text-xl font-medium mb-4"
                style={{ color: '#16293B' }}
              >
                Students
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
                  aria-busy="true"
                >
                  {[0, 1, 2, 3, 4, 5].map(idx => (
                    <div
                      key={idx}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 border-b last:border-b-0"
                      style={{ borderColor: '#EFECE6' }}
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
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
                >
                  {students.map(student => (
                    <StudentTopicRow key={student.id} classId={classId} student={student} />
                  ))}
                </div>
              )}
            </section>

            {/* Questions on this topic */}
            <section aria-label="Questions on this topic">
              <h2
                className="font-display text-xl font-medium mb-4"
                style={{ color: '#16293B' }}
              >
                Questions on this topic
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
                  aria-busy="true"
                >
                  {[0, 1, 2].map(idx => (
                    <div
                      key={idx}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b last:border-b-0"
                      style={{ borderColor: '#EFECE6' }}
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
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
                >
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
