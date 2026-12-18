/**
 * SystemHealthPanel — calm, teacher-only analysis health panel on ClassDashboardPage.
 *
 * - Quiet single-row summary when healthy: "All analyses are up to date".
 * - Expands automatically when anything needs attention (pending/processing/failed > 0
 *   or AI service state !== 'ok') or when visited via #system-health.
 * - Polls every 20s ONLY while the panel is open or analyses are pending/processing.
 * - No alarming reds: calm sage, slate, and amber tones only.
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import Button from '../common/Button.jsx'
import { useToast } from '../feedback/index.js'
import { getClassAnalysisHealth, retryClassAnalyses } from '../../services/classApi.js'

const HEALTH_POLL_MS = 20_000

function formatAiStateLabel(state) {
  if (state === 'cooldown') return 'Delayed'
  if (state === 'open' || state === 'config_error') return 'Paused'
  return 'Working normally'
}

function formatPlainError(raw) {
  if (!raw) return 'None'
  const text = String(raw).toLowerCase()
  if (text.includes('rate_limited') || text.includes('ai_busy')) {
    return 'The AI service was busy. Waiting answers will finish automatically.'
  }
  if (text.includes('ai_unavailable')) {
    return 'The AI service was temporarily unavailable and will retry automatically.'
  }
  if (text.includes('provider_config_error')) {
    return 'The AI service is paused and needs attention before analyses resume.'
  }
  if (text.includes('timeout') || text.includes('503') || text.includes('500') || text.includes('502') || text.includes('504')) {
    return 'The AI service took too long to respond on a recent answer.'
  }
  if (text.includes('source_deleted')) {
    return 'A question or quiz was removed before analysis completed.'
  }
  return 'A recent answer could not be analysed on the first try.'
}

export default function SystemHealthPanel({ classId, initialHashOpen = false }) {
  const { toast } = useToast()
  const sectionRef = useRef(null)
  const mountedRef = useRef(true)

  const [health, setHealth] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [open, setOpen] = useState(Boolean(initialHashOpen))
  const [retrying, setRetrying] = useState(false)
  const hasAutoOpenedRef = useRef(Boolean(initialHashOpen))

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const fetchHealth = useCallback(async () => {
    if (!classId) return null
    try {
      const data = await getClassAnalysisHealth({ classId })
      if (!mountedRef.current) return null
      setHealth(data)
      setLoadError(null)
      if (data && data.healthy === false && !hasAutoOpenedRef.current) {
        hasAutoOpenedRef.current = true
        setOpen(true)
      }
      return data
    } catch (err) {
      if (!mountedRef.current) return null
      setLoadError(err?.message || 'Could not load system health right now.')
      return null
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [classId])

  // Initial load on mount / class change
  useEffect(() => {
    setLoading(true)
    fetchHealth()
  }, [fetchHealth])

  // Scroll into view when opened via #system-health anchor
  useEffect(() => {
    if (initialHashOpen && sectionRef.current && typeof sectionRef.current.scrollIntoView === 'function') {
      sectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [initialHashOpen])

  const counts = health?.counts ?? { pending: 0, processing: 0, failed: 0 }
  const aiState = health?.ai?.state ?? 'ok'
  const isHealthy = health ? Boolean(health.healthy) : true
  const hasActiveWork = counts.pending > 0 || counts.processing > 0
  const shouldPoll = open || hasActiveWork

  // Poll every 20s ONLY while panel is open or something is pending/processing
  useEffect(() => {
    if (!shouldPoll || !classId) return undefined
    const timer = setInterval(() => {
      fetchHealth()
    }, HEALTH_POLL_MS)
    return () => clearInterval(timer)
  }, [shouldPoll, classId, fetchHealth])

  async function handleRetryFailed() {
    if (retrying || !classId) return
    setRetrying(true)
    try {
      const res = await retryClassAnalyses({ classId })
      const requeued = res?.requeued ?? 0
      if (requeued > 0) {
        toast.success(
          `Reset ${requeued} failed ${requeued === 1 ? 'analysis' : 'analyses'} to retry`
        )
      } else {
        toast.info('No failed analyses needed retrying')
      }
      await fetchHealth()
    } catch (err) {
      toast.error(err?.message || 'Could not retry failed analyses right now.')
    } finally {
      if (mountedRef.current) setRetrying(false)
    }
  }

  const aiLabel = formatAiStateLabel(aiState)
  const summaryText = loading && !health
    ? 'Checking analysis status…'
    : loadError && !health
      ? 'System health unavailable'
      : isHealthy
        ? 'All analyses are up to date'
        : counts.failed > 0
          ? `${counts.failed} ${counts.failed === 1 ? 'analysis needs' : 'analyses need'} a retry`
          : aiState === 'open' || aiState === 'config_error'
            ? 'Analysis is temporarily paused'
            : hasActiveWork
              ? `${counts.pending + counts.processing} ${counts.pending + counts.processing === 1 ? 'analysis is' : 'analyses are'} in progress`
              : 'Analysis is currently delayed'

  const dotClass = isHealthy
    ? 'bg-sage-dark'
    : 'bg-amber-dark'

  const aiChipClass = aiState === 'ok'
    ? 'bg-sage-light text-sage-dark border border-sage-border'
    : 'bg-amber-light text-amber-dark border border-amber/40'

  return (
    <section
      id="system-health"
      ref={sectionRef}
      aria-label="System health"
      className="rounded-xl border border-border bg-surface overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="system-health-body"
        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left bg-transparent border-0 cursor-pointer transition-colors duration-150 hover:bg-muted-surface/60"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
          />
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
              System health
            </span>
            <span className="text-sm font-medium text-ink truncate">
              {summaryText}
            </span>
          </div>
        </div>

        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`text-slate shrink-0 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`}
        >
          <path
            d="M4 6l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <div
        id="system-health-body"
        className="grid transition-[grid-template-rows] duration-200 ease-out"
        style={{ gridTemplateRows: open ? '1fr' : '0fr' }}
      >
        <div className="overflow-hidden">
          <div className="px-5 pb-5 pt-3 border-t border-border-subtle flex flex-col gap-4">
            {loadError ? (
              <p className="text-sm text-slate">{loadError}</p>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg border border-border-subtle bg-paper px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">
                      Pending
                    </div>
                    <div className="text-lg font-semibold text-ink tabular-nums mt-0.5">
                      {counts.pending}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border-subtle bg-paper px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">
                      Processing
                    </div>
                    <div className="text-lg font-semibold text-ink tabular-nums mt-0.5">
                      {counts.processing}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border-subtle bg-paper px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">
                      Failed
                    </div>
                    <div className="text-lg font-semibold text-ink tabular-nums mt-0.5">
                      {counts.failed}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border-subtle bg-paper px-3.5 py-2.5 flex flex-col justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">
                      AI service
                    </div>
                    <div className="mt-1">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${aiChipClass}`}>
                        {aiLabel}
                      </span>
                    </div>
                  </div>
                </div>

                {health?.last_error && (
                  <p className="text-xs text-slate leading-relaxed">
                    <span className="font-semibold text-charcoal">Last issue: </span>
                    {formatPlainError(health.last_error)}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-slate">
                    Updates automatically every 20 seconds while open.
                  </p>
                  <Button
                    variant="secondary"
                    onClick={handleRetryFailed}
                    loading={retrying}
                    disabled={counts.failed === 0}
                    className="py-1.5 px-3.5 text-xs"
                  >
                    Retry failed
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
