/**
 * TopicDrilldownModal — displays all students for a given topic ordered by
 * gap severity (Critical -> Weak -> Strong -> Not attempted), with root gaps
 * and teacher reports.
 */
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import Spinner from '../common/Spinner.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import supabase from '../../lib/supabaseClient.js'
import { getTopicDrilldown } from '../../services/analyticsApi.js'

const STATUS_BADGE = {
  strong:        { label: 'Strong',        bg: '#EDF2EC', color: '#3A6E37' },
  weak:          { label: 'Weak',          bg: '#FDF4E7', color: '#A86210' },
  critical:      { label: 'Critical gap',  bg: '#F7E9E7', color: '#C0463E' },
  not_attempted: { label: 'Not attempted', bg: '#F2F0EB', color: '#8A94A6' },
}

export default function TopicDrilldownModal({ classId, topic, onClose, onSelectStudent }) {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)

  useEffect(() => {
    if (!topic) return

    const handleKeyDown = e => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [topic, onClose])

  useEffect(() => {
    if (!topic) return
    let active = true

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        if (sessionError || !session) throw new Error('No active session.')

        const res = await getTopicDrilldown({
          accessToken: session.access_token,
          classId,
          topic,
        })
        if (active) setData(res)
      } catch (err) {
        if (active) setError(err.message || 'Could not load topic diagnostics.')
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => { active = false }
  }, [classId, topic])

  if (!topic) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="topic-drilldown-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl shadow-xl border flex flex-col overflow-hidden"
        style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
      >
        {/* Header */}
        <div
          className="px-6 py-5 flex items-start justify-between gap-4 border-b"
          style={{ borderColor: '#E2DED8', backgroundColor: '#F6F5F1' }}
        >
          <div>
            <h2
              id="topic-drilldown-title"
              className="font-display text-2xl font-semibold"
              style={{ color: '#16293B' }}
            >
              {topic}
            </h2>
            {data && (
              <p className="text-sm mt-0.5" style={{ color: '#8A94A6' }}>
                {data.question_count} {data.question_count === 1 ? 'question' : 'questions'} ·{' '}
                {data.struggling_count} {data.struggling_count === 1 ? 'student' : 'students'} struggling
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close topic diagnostics"
            className="p-2 rounded-lg cursor-pointer bg-transparent border-0"
            style={{ color: '#8A94A6' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-3">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-3 text-sm" style={{ color: '#8A94A6' }}>
              <Spinner color="ink" size={18} />
              Loading topic breakdown…
            </div>
          ) : error ? (
            <ErrorBanner>{error}</ErrorBanner>
          ) : data?.students?.length === 0 ? (
            <p className="text-sm" style={{ color: '#8A94A6' }}>
              No students are enrolled in this class yet.
            </p>
          ) : (
            data.students.map(student => {
              const badge = STATUS_BADGE[student.status] || STATUS_BADGE.not_attempted
              return (
                <div
                  key={student.id}
                  className="rounded-xl border p-4 flex flex-col gap-2"
                  style={{ backgroundColor: '#FFFFFF', borderColor: '#E2DED8' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        onSelectStudent?.(student.id)
                      }}
                      className="text-sm font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0"
                      style={{ color: '#16293B' }}
                    >
                      {student.full_name}
                    </button>

                    <div className="flex items-center gap-2">
                      {student.accuracy !== null && (
                        <span className="text-xs" style={{ color: '#8A94A6' }}>
                          {student.correct_count}/{student.attempt_count} ({student.accuracy}%)
                        </span>
                      )}
                      <span
                        className="text-xs font-semibold px-2.5 py-0.5 rounded-full"
                        style={{ backgroundColor: badge.bg, color: badge.color }}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>

                  {student.root_gaps?.length > 0 && (
                    <div className="text-xs">
                      <span className="font-semibold" style={{ color: '#C0463E' }}>Root gaps: </span>
                      <span style={{ color: '#26313D' }}>{student.root_gaps.join(' · ')}</span>
                    </div>
                  )}

                  {student.teacher_reports?.length > 0 && (
                    <p className="text-xs leading-relaxed" style={{ color: '#8A94A6' }}>
                      {student.teacher_reports[0]}
                    </p>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
