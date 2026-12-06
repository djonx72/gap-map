/**
 * StudentDrilldownModal — displays a student's full diagnostic profile,
 * topic mastery, submitted answers, root gaps, and AI teacher reports.
 */
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import Spinner from '../common/Spinner.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import TypeBadge from './TypeBadge.jsx'
import DifficultyBadge from './DifficultyBadge.jsx'
import supabase from '../../lib/supabaseClient.js'
import { getStudentDrilldown } from '../../services/analyticsApi.js'

const STATUS_BADGE = {
  strong:        { label: 'Strong',        bg: '#EDF2EC', color: '#3A6E37' },
  weak:          { label: 'Weak',          bg: '#FDF4E7', color: '#A86210' },
  critical:      { label: 'Critical gap',  bg: '#F7E9E7', color: '#C0463E' },
  not_attempted: { label: 'Not attempted', bg: '#F2F0EB', color: '#8A94A6' },
}

export default function StudentDrilldownModal({ classId, studentId, onClose }) {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)

  useEffect(() => {
    if (!studentId) return

    const handleKeyDown = e => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [studentId, onClose])

  useEffect(() => {
    if (!studentId) return
    let active = true

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        if (sessionError || !session) throw new Error('No active session.')

        const res = await getStudentDrilldown({
          accessToken: session.access_token,
          classId,
          studentId,
        })
        if (active) setData(res)
      } catch (err) {
        if (active) setError(err.message || 'Could not load student profile.')
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => { active = false }
  }, [classId, studentId])

  if (!studentId) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-drilldown-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] rounded-2xl shadow-xl border flex flex-col overflow-hidden"
        style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
      >
        {/* Header */}
        <div
          className="px-6 py-5 flex items-start justify-between gap-4 border-b"
          style={{ borderColor: '#E2DED8', backgroundColor: '#F6F5F1' }}
        >
          <div>
            <h2
              id="student-drilldown-title"
              className="font-display text-2xl font-semibold"
              style={{ color: '#16293B' }}
            >
              {data?.student?.full_name || 'Student diagnostics'}
            </h2>
            {data?.student && (
              <p className="text-sm mt-0.5" style={{ color: '#8A94A6' }}>
                {data.student.accuracy !== null
                  ? `${data.student.accuracy}% accuracy · ${data.student.correct_count} of ${data.student.answered_count} correct`
                  : 'No analysed submissions yet'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close student diagnostics"
            className="p-2 rounded-lg cursor-pointer bg-transparent border-0"
            style={{ color: '#8A94A6' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-6">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-3 text-sm" style={{ color: '#8A94A6' }}>
              <Spinner color="ink" size={18} />
              Loading student diagnostics…
            </div>
          ) : error ? (
            <ErrorBanner>{error}</ErrorBanner>
          ) : data ? (
            <>
              {/* Topic breakdown */}
              {data.topics?.length > 0 && (
                <section>
                  <h3 className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: '#8A94A6' }}>
                    Topic mastery
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {data.topics.map(t => {
                      const badge = STATUS_BADGE[t.status] || STATUS_BADGE.not_attempted
                      return (
                        <div
                          key={t.topic}
                          className="rounded-xl border p-4 flex flex-col gap-1.5"
                          style={{ backgroundColor: '#FFFFFF', borderColor: '#E2DED8' }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold" style={{ color: '#16293B' }}>
                              {t.topic}
                            </span>
                            <span
                              className="text-xs font-semibold px-2 py-0.5 rounded-full"
                              style={{ backgroundColor: badge.bg, color: badge.color }}
                            >
                              {t.accuracy !== null ? `${t.accuracy}%` : badge.label}
                            </span>
                          </div>
                          {t.root_gaps?.length > 0 && (
                            <p className="text-xs" style={{ color: '#C0463E' }}>
                              Root gap: {t.root_gaps.join(', ')}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>
              )}

              {/* Detailed submissions & AI teacher reports */}
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: '#8A94A6' }}>
                  Submissions & AI Teacher Reports
                </h3>

                {data.submissions?.length === 0 ? (
                  <p className="text-sm" style={{ color: '#8A94A6' }}>
                    This student hasn't submitted any answers in this class yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-4">
                    {data.submissions.map(sub => (
                      <div
                        key={sub.submission_id}
                        className="rounded-xl border p-5 flex flex-col gap-3"
                        style={{ backgroundColor: '#FFFFFF', borderColor: '#E2DED8' }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <TypeBadge type={sub.type} />
                            <DifficultyBadge level={sub.difficulty} />
                            <span className="text-xs font-medium" style={{ color: '#8A94A6' }}>
                              {sub.topic}
                            </span>
                          </div>
                          <span
                            className="text-xs font-semibold px-2.5 py-0.5 rounded-full"
                            style={
                              sub.is_correct
                                ? { backgroundColor: '#EDF2EC', color: '#3A6E37' }
                                : { backgroundColor: '#F7E9E7', color: '#C0463E' }
                            }
                          >
                            {sub.is_correct ? 'Correct' : 'Incorrect'}
                          </span>
                        </div>

                        <p className="text-sm font-semibold" style={{ color: '#16293B' }}>
                          {sub.question_text}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                          <div className="rounded-lg p-3" style={{ backgroundColor: '#F6F5F1' }}>
                            <div className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: '#8A94A6' }}>
                              Student answer
                            </div>
                            <p style={{ color: '#26313D', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                              {sub.student_answer}
                            </p>
                          </div>
                          <div className="rounded-lg p-3" style={{ backgroundColor: '#F6F5F1' }}>
                            <div className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: '#8A94A6' }}>
                              Expected answer
                            </div>
                            <p style={{ color: '#26313D', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                              {sub.correct_answer}
                            </p>
                          </div>
                        </div>

                        {sub.root_gap && (
                          <div className="text-sm">
                            <span className="font-semibold" style={{ color: '#C0463E' }}>Root gap: </span>
                            <span style={{ color: '#26313D' }}>{sub.root_gap}</span>
                          </div>
                        )}

                        {sub.teacher_report && (
                          <div
                            className="rounded-lg p-3.5 text-sm leading-relaxed"
                            style={{
                              backgroundColor: '#FDF4E7',
                              borderLeft: '3px solid #E2963C',
                              color: '#26313D',
                            }}
                          >
                            <div className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: '#A86210' }}>
                              AI Teacher Report
                            </div>
                            {sub.teacher_report}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
