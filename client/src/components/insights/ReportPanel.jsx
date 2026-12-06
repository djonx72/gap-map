/**
 * ReportPanel — one-click AI class report section with deliberate loading state,
 * ranked GapReportCards, empty states, data-only fallback notice, and aria-live announcements.
 */
import { useState, useRef, useEffect } from 'react'
import Button from '../common/Button.jsx'
import Spinner from '../common/Spinner.jsx'
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import GapReportCard from './GapReportCard.jsx'

function formatGeneratedTime(isoString) {
  if (!isoString) return 'just now'
  try {
    const date = new Date(isoString)
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return 'just now'
  }
}

export default function ReportPanel({ classId, onGenerate, studentCount }) {
  const [report, setReport] = useState(null)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  async function handleGenerate() {
    if (generating) return
    setGenerating(true)
    setError(null)
    setAnnouncement("Reading your class's results…")

    try {
      const data = await onGenerate(classId)
      if (!mountedRef.current) return
      setReport(data)

      if (data?.reason === 'insufficient_data') {
        setAnnouncement("There isn't enough data yet. Reports need at least a few analysed answers.")
      } else if (data?.reason === 'no_significant_gaps') {
        setAnnouncement('No significant gaps found — your class is doing well.')
      } else {
        const count = data?.gaps?.length ?? 0
        setAnnouncement(`Class report ready with ${count} key ${count === 1 ? 'gap' : 'gaps'}.`)
      }
    } catch (err) {
      if (!mountedRef.current) return
      const message =
        err?.message || 'Could not generate the class report right now. Please try again shortly.'
      setError(message)
      setAnnouncement(message)
    } finally {
      if (mountedRef.current) {
        setGenerating(false)
      }
    }
  }

  const totalStudents = report?.based_on?.students ?? studentCount
  const analysedCount = report?.based_on?.analysed_answers ?? 0
  const gaps = (report?.gaps ?? []).slice(0, 3)

  return (
    <section aria-label="Class report" className="flex flex-col gap-5">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <div>
        <h2 className="font-display text-xl font-medium text-ink">
          Class report
        </h2>
        <p className="text-sm mt-1 text-slate">
          A short summary of where your class is struggling most and what to try next.
        </p>
      </div>

      {error && <ErrorBanner>{error}</ErrorBanner>}

      {(!report || error) && !generating && (
        <div>
          <Button onClick={handleGenerate} variant="primary">
            Generate report
          </Button>
        </div>
      )}

      {generating && (
        <div className="flex flex-col gap-5" aria-busy="true">
          <div className="rounded-2xl border border-border bg-surface py-6 px-6 flex items-center justify-center gap-3 text-center">
            <Spinner color="amber" size={18} />
            <p className="text-sm font-medium text-charcoal">
              Reading your class&apos;s results…
            </p>
          </div>

          <div className="flex flex-col gap-4">
            {[0, 1, 2].map(idx => (
              <div
                key={idx}
                className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <SkeletonBlock width="24px" height="28px" radius="0.375rem" />
                  <div className="flex flex-col gap-2 flex-1">
                    <SkeletonBlock width="180px" height="20px" radius="0.375rem" />
                    <SkeletonBlock width="220px" height="14px" radius="0.25rem" />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <SkeletonBlock width="100%" height="14px" radius="0.25rem" />
                  <SkeletonBlock width="88%" height="14px" radius="0.25rem" />
                </div>
                <div className="rounded-r-lg px-4 py-3.5 bg-paper border-l-[3px] border-border">
                  <SkeletonBlock width="110px" height="12px" radius="0.25rem" className="mb-2" />
                  <SkeletonBlock width="94%" height="14px" radius="0.25rem" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!generating && report && (
        <div className="flex flex-col gap-4">
          {report.reason === 'insufficient_data' ? (
            <div className="rounded-2xl border border-border bg-surface px-6 py-8 text-sm leading-relaxed text-charcoal">
              There isn&apos;t enough data yet. Reports need at least a few analysed answers.
            </div>
          ) : report.reason === 'no_significant_gaps' ? (
            <div className="rounded-2xl border border-sage-border bg-sage-light px-6 py-8 text-sm font-medium leading-relaxed text-sage-dark">
              No significant gaps found — your class is doing well.
            </div>
          ) : (
            <>
              {report.ai_generated === false && (
                <p className="text-xs text-slate">
                  Showing a data-only summary — AI suggestions weren&apos;t available.
                </p>
              )}

              <div className="flex flex-col gap-4">
                {gaps.map(gap => (
                  <GapReportCard
                    key={`${gap.rank}-${gap.topic}`}
                    gap={gap}
                    totalStudents={totalStudents}
                  />
                ))}
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <span className="text-slate">
              Generated {formatGeneratedTime(report.generated_at)} from {analysedCount}{' '}
              {analysedCount === 1 ? 'analysed answer' : 'analysed answers'}
            </span>

            <button
              type="button"
              onClick={handleGenerate}
              className="font-medium text-slate hover:text-ink underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer"
            >
              Regenerate
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
