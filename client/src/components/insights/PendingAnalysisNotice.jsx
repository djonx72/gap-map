import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'

/**
 * PendingAnalysisNotice — slim, calm muted notice shown only when
 * answers are still awaiting analysis. Optionally includes a link to the
 * class dashboard's System health panel and/or a one-click retry button.
 */
export default function PendingAnalysisNotice({ count = 0, onRetryAnalysis, healthHref }) {
  const [retrying, setRetrying] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [error, setError] = useState(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  if (!count || count <= 0) return null

  async function handleRetry() {
    if (!onRetryAnalysis || retrying) return
    setRetrying(true)
    setFeedback(null)
    setError(null)
    try {
      const res = await onRetryAnalysis()
      if (!mountedRef.current) return
      const requeued = res?.requeued ?? 0
      if (requeued > 0) {
        setFeedback(
          `Requeued ${requeued} failed ${requeued === 1 ? 'answer' : 'answers'} for analysis. Refresh in a moment to see updated results.`
        )
      } else {
        setFeedback('All awaiting answers are already queued for analysis.')
      }
    } catch (err) {
      if (!mountedRef.current) return
      setError(err?.message || 'Could not retry failed analyses right now.')
    } finally {
      if (mountedRef.current) setRetrying(false)
    }
  }

  return (
    <div
      role="status"
      className="px-4 py-2.5 rounded-lg border border-border bg-surface text-sm text-slate flex flex-col gap-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          {count} {count === 1 ? 'answer is' : 'answers are'} still awaiting analysis and{' '}
          {count === 1 ? "isn't" : "aren't"} counted yet.
        </span>

        <div className="flex items-center gap-4 shrink-0">
          {healthHref && (
            <Link
              to={healthHref}
              className="text-xs font-semibold text-ink underline underline-offset-2 hover:text-amber-dark"
            >
              View system health
            </Link>
          )}
          {onRetryAnalysis && (
            <button
              type="button"
              onClick={handleRetry}
              disabled={retrying}
              className="text-xs font-semibold text-ink underline underline-offset-2 hover:text-amber-dark disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              {retrying ? 'Retrying…' : 'Retry analysis'}
            </button>
          )}
        </div>
      </div>

      {feedback && <p className="text-xs text-sage-dark">{feedback}</p>}
      {error && (
        <p role="alert" className="text-xs text-brick">
          {error}
        </p>
      )}
    </div>
  )
}
