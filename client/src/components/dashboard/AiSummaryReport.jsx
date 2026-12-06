/**
 * AiSummaryReport — one-click class-wide AI diagnostic report showing the
 * top 3 gaps in the class and concrete suggested teaching actions.
 */
import { useState } from 'react'
import { Sparkles, RefreshCw } from 'lucide-react'
import Button from '../common/Button.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import supabase from '../../lib/supabaseClient.js'
import { generateClassSummary } from '../../services/analyticsApi.js'

export default function AiSummaryReport({ classId, hasSubmissions }) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)

  async function handleGenerate() {
    setLoading(true)
    setError(null)
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session) throw new Error('No active session.')

      const data = await generateClassSummary({
        accessToken: session.access_token,
        classId,
      })
      setSummary(data)
    } catch (err) {
      setError(err.message || 'Could not generate AI summary report.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="rounded-2xl border p-6 md:p-8"
      style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Sparkles size={18} style={{ color: '#E2963C' }} aria-hidden="true" />
            <h2 className="text-xl font-semibold" style={{ color: '#16293B' }}>
              AI Class Summary Report
            </h2>
          </div>
          <p className="text-sm" style={{ color: '#8A94A6' }}>
            Identify the top 3 root knowledge gaps across your class with suggested teaching actions.
          </p>
        </div>

        <Button
          onClick={handleGenerate}
          loading={loading}
          variant={summary ? 'secondary' : 'primary'}
          className="shrink-0 py-2.5 px-4 text-xs"
        >
          {loading ? (
            'Analysing class…'
          ) : summary ? (
            <>
              <RefreshCw size={14} aria-hidden="true" />
              Refresh report
            </>
          ) : (
            'Generate AI summary'
          )}
        </Button>
      </div>

      {error && <ErrorBanner className="mb-4">{error}</ErrorBanner>}

      {!summary && !loading && !error && (
        <p className="text-sm" style={{ color: '#8A94A6' }}>
          {hasSubmissions
            ? 'Click "Generate AI summary" to synthesise all student diagnostics into your top classroom priorities.'
            : 'Once students submit quiz answers, you can generate an AI summary report here.'}
        </p>
      )}

      {summary && (
        <div className="flex flex-col gap-5 mt-2">
          <div
            className="rounded-xl p-4 text-sm leading-relaxed border"
            style={{ backgroundColor: '#F6F5F1', borderColor: '#E2DED8', color: '#26313D' }}
          >
            {summary.overview}
          </div>

          {summary.top_gaps && summary.top_gaps.length > 0 && (
            <div className="grid grid-cols-1 gap-4">
              {summary.top_gaps.map(item => (
                <div
                  key={item.rank}
                  className="rounded-xl border p-5 flex flex-col gap-3"
                  style={{ backgroundColor: '#FFFFFF', borderColor: '#E2DED8' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold"
                        style={{ backgroundColor: '#16293B', color: '#F6F5F1' }}
                      >
                        {item.rank}
                      </span>
                      <h3 className="text-base font-semibold" style={{ color: '#16293B' }}>
                        {item.gap}
                      </h3>
                    </div>

                    <span
                      className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold"
                      style={{ backgroundColor: '#F7E9E7', color: '#C0463E' }}
                    >
                      {item.affected_students} {item.affected_students === 1 ? 'student' : 'students'} affected
                    </span>
                  </div>

                  {item.topics_impacted?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs" style={{ color: '#8A94A6' }}>Topics:</span>
                      {item.topics_impacted.map(topic => (
                        <span
                          key={topic}
                          className="text-xs px-2 py-0.5 rounded"
                          style={{ backgroundColor: '#F0EDE8', color: '#26313D' }}
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  )}

                  {item.why_it_matters && (
                    <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
                      {item.why_it_matters}
                    </p>
                  )}

                  {item.teaching_action && (
                    <div
                      className="rounded-lg p-3.5 border-l-3"
                      style={{
                        backgroundColor: '#FDF4E7',
                        borderLeft: '3px solid #E2963C',
                      }}
                    >
                      <div
                        className="text-xs font-semibold uppercase tracking-wider mb-1"
                        style={{ color: '#A86210' }}
                      >
                        Suggested teaching action
                      </div>
                      <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
                        {item.teaching_action}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
