/**
 * StudentInsightsPage — individual student insights view for teachers.
 *
 * Route: /class/:classId/insights/students/:studentId
 * Displays:
 *  - DashboardNav
 *  - StudentSummaryHeader
 *  - "By topic" list of TopicBreakdownRows
 *  - "Answers" list of expandable AnswerReviewCards with "All | Needs work" filter
 */
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import StudentSummaryHeader from '../components/insights/StudentSummaryHeader.jsx'
import TopicBreakdownRow from '../components/insights/TopicBreakdownRow.jsx'
import AnswerReviewCard from '../components/insights/AnswerReviewCard.jsx'
import supabase from '../lib/supabaseClient.js'
import { useAuth } from '../context/AuthContext.jsx'
import { getStudentDetail } from '../services/insightsApi.js'

const EMPTY_LIST = []
const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'needs_work', label: 'Needs work' },
]

export default function StudentInsightsPage() {
  const { classId, studentId } = useParams()
  const navigate = useNavigate()
  const { profile, logout } = useAuth()

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [filter, setFilter] = useState('all')
  const [announcement, setAnnouncement] = useState('')

  const loadStudent = useCallback(async () => {
    setLoading(true)
    setError(null)
    setNotFound(false)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

      const result = await getStudentDetail({
        accessToken: session.access_token,
        classId,
        studentId,
      })
      setData(result)
    } catch (err) {
      if (err?.status === 404) {
        setNotFound(true)
      } else {
        setError(err?.message || 'Could not load student insights.')
      }
    } finally {
      setLoading(false)
    }
  }, [classId, studentId])

  useEffect(() => {
    let active = true

    const run = async () => {
      setLoading(true)
      setError(null)
      setNotFound(false)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')

        const result = await getStudentDetail({
          accessToken: session.access_token,
          classId,
          studentId,
        })
        if (active) setData(result)
      } catch (err) {
        if (!active) return
        if (err?.status === 404) {
          setNotFound(true)
        } else {
          setError(err?.message || 'Could not load student insights.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    run()

    return () => {
      active = false
    }
  }, [classId, studentId])

  const topics = data?.topics ?? EMPTY_LIST
  const answers = data?.answers ?? EMPTY_LIST

  const filteredAnswers = useMemo(() => {
    if (filter === 'needs_work') {
      return answers.filter(a => a.analysed && a.is_correct === false)
    }
    return answers
  }, [answers, filter])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  const userName = profile?.full_name ?? 'Teacher'
  const userRole = profile?.role ?? 'teacher'

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ backgroundColor: '#F6F5F1' }}
    >
      <DashboardNav userName={userName} role={userRole} onLogout={handleLogout} />

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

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
              heading="We couldn't find that student."
              body={
                <span className="flex flex-col items-center gap-3">
                  They may no longer be enrolled in this class, or the link might be out of date.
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
                onClick={loadStudent}
                className="text-sm font-semibold underline underline-offset-2 cursor-pointer"
                style={{ color: '#C0463E' }}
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

            {/* By topic section */}
            <section aria-label="Performance by topic">
              <h2
                className="font-display text-xl font-medium mb-4"
                style={{ color: '#16293B' }}
              >
                By topic
              </h2>

              {loading ? (
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
                  aria-busy="true"
                >
                  {[0, 1, 2, 3, 4].map(idx => (
                    <div
                      key={idx}
                      className="py-3.5 px-4 flex items-center gap-4 border-b last:border-b-0"
                      style={{ borderColor: '#EFECE6' }}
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
                <div
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
                >
                  {topics.map(topic => (
                    <TopicBreakdownRow key={topic.key} classId={classId} topic={topic} />
                  ))}
                </div>
              )}
            </section>

            {/* Answers section */}
            <section aria-label="Student answers">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                <h2
                  className="font-display text-xl font-medium"
                  style={{ color: '#16293B' }}
                >
                  Answers
                </h2>

                <div
                  className="inline-flex rounded-lg p-1 self-start sm:self-auto"
                  style={{ backgroundColor: '#E8E6E0' }}
                  role="radiogroup"
                  aria-label="Filter answers"
                >
                  {FILTER_OPTIONS.map(opt => {
                    const selected = filter === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={loading}
                        onClick={() => setFilter(opt.id)}
                        className="px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-150 cursor-pointer disabled:cursor-default whitespace-nowrap"
                        style={
                          selected
                            ? {
                                backgroundColor: '#16293B',
                                color: '#F6F5F1',
                                boxShadow: '0 1px 2px rgba(0,0,0,0.14)',
                              }
                            : {
                                backgroundColor: 'transparent',
                                color: '#8A94A6',
                              }
                        }
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {loading ? (
                <div className="flex flex-col gap-3" aria-busy="true">
                  {[0, 1, 2, 3].map(idx => (
                    <div
                      key={idx}
                      className="rounded-2xl border px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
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
                <div
                  className="rounded-2xl border px-6 py-8 text-sm"
                  style={{
                    backgroundColor: '#FDFCF9',
                    borderColor: '#E2DED8',
                    color: '#26313D',
                  }}
                >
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
