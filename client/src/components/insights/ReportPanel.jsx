/**
 * ReportPanel — one-click AI class report section with deliberate loading state,
 * ranked GapReportCards, empty states, data-only fallback notice, and aria-live announcements.
 *
 * Props:
 *  - classId: string
 *  - onGenerate: (classId: string) => Promise<Report>
 *  - studentCount: number (optional fallback denominator for evidence line)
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
      {/* Live region for screen readers */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Section header */}
      <div>
        <h2
          className="font-display text-xl font-medium"
          style={{ color: '#16293B' }}
        >
          Class report
        </h2>
        <p className="text-sm mt-1" style={{ color: '#8A94A6' }}>
          A short summary of where your class is struggling most and what to try next.
        </p>
      </div>

      {/* Error banner strictly above the button */}
      {error && <ErrorBanner>{error}</ErrorBanner>}

      {/* Initial / retry action button */}
      {(!report || error) && !generating && (
        <div>
          <Button onClick={handleGenerate} variant="primary">
            Generate report
          </Button>
        </div>
      )}

      {/* Deliberate generating state */}
      {generating && (
        <div className="flex flex-col gap-5" aria-busy="true">
          <div
            className="rounded-2xl border py-6 px-6 flex items-center justify-center gap-3 text-center"
            style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
          >
            <Spinner color="amber" size={18} />
            <p className="text-sm font-medium" style={{ color: '#26313D' }}>
              Reading your class&apos;s results…
            </p>
          </div>

          <div className="flex flex-col gap-4">
            {[0, 1, 2].map(idx => (
              <div
                key={idx}
                className="rounded-2xl border p-6 flex flex-col gap-4"
                style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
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
                <div
                  className="rounded-r-lg px-4 py-3.5"
                  style={{ backgroundColor: '#F6F5F1', borderLeft: '3px solid #E2DED8' }}
                >
                  <SkeletonBlock width="110px" height="12px" radius="0.25rem" className="mb-2" />
                  <SkeletonBlock width="94%" height="14px" radius="0.25rem" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Report result */}
      {!generating && report && (
        <div className="flex flex-col gap-4">
          {report.reason === 'insufficient_data' ? (
            <div
              className="rounded-2xl border px-6 py-8 text-sm leading-relaxed"
              style={{
                backgroundColor: '#FDFCF9',
                borderColor: '#E2DED8',
                color: '#26313D',
              }}
            >
              There isn&apos;t enough data yet. Reports need at least a few analysed answers.
            </div>
          ) : report.reason === 'no_significant_gaps' ? (
            <div
              className="rounded-2xl border px-6 py-8 text-sm font-medium leading-relaxed"
              style={{
                backgroundColor: 'color-mix(in srgb, #7A9B76 12%, #FDFCF9)',
                borderColor: 'color-mix(in srgb, #7A9B76 30%, #E2DED8)',
                color: 'color-mix(in srgb, #7A9B76 48%, #16293B)',
              }}
            >
              No significant gaps found — your class is doing well.
            </div>
          ) : (
            <>
              {report.ai_generated === false && (
                <p className="text-xs" style={{ color: '#8A94A6' }}>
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

          {/* Footer metadata + quiet Regenerate button */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <span style={{ color: '#8A94A6' }}>
              Generated {formatGeneratedTime(report.generated_at)} from {analysedCount}{' '}
              {analysedCount === 1 ? 'analysed answer' : 'analysed answers'}
            </span>

            <button
              type="button"
              onClick={handleGenerate}
              className="font-medium underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer"
              style={{ color: '#8A94A6' }}
              onMouseEnter={e => { e.currentTarget.style.color = '#16293B' }}
              onMouseLeave={e => { e.currentTarget.style.color = '#8A94A6' }}
            >
              Regenerate
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
