import MathText from '../math/MathText.jsx'
/**
 * ReportPanel — saved, stale-aware AI class report section.
 *
 * Loads the latest saved report via GET on mount and whenever the quiz/groupBy scope changes
 * (never triggers AI generation on page load). Supports deliberate generation/regeneration,
 * ranked GapReportCards, teaching actions, student check-in links (with "Former student"
 * fallback), copyable warm-up question, stale indicator, empty reasons, and 429 error handling.
 */
import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Button from '../common/Button.jsx'
import Spinner from '../common/Spinner.jsx'
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import Reveal from '../motion/Reveal.jsx'
import { useToast } from '../feedback/index.js'
import GapReportCard from './GapReportCard.jsx'
import '../../styles/insights.css'

function formatGeneratedDate(isoString) {
  if (!isoString) return 'just now'
  try {
    const date = new Date(isoString)
    if (Number.isNaN(date.getTime())) return 'just now'
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return 'just now'
  }
}

export default function ReportPanel({
  classId,
  quizId = '',
  groupBy = 'topic',
  attempt = 'latest',
  onLoadLatest,
  onGenerate,
  studentCount,
}) {
  const [report, setReport] = useState(null)
  const [loadingSaved, setLoadingSaved] = useState(Boolean(onLoadLatest))
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyAnnouncement, setCopyAnnouncement] = useState('')
  const { toast } = useToast()

  const mountedRef = useRef(true)
  const copyTimerRef = useRef(null)
  const onLoadLatestRef = useRef(onLoadLatest)
  onLoadLatestRef.current = onLoadLatest

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  // Load saved report for the current (classId, quizId, groupBy) scope without calling AI
  useEffect(() => {
    const loader = onLoadLatestRef.current
    setError(null)
    setCopied(false)
    setCopyAnnouncement('')

    if (typeof loader !== 'function') {
      setLoadingSaved(false)
      return undefined
    }

    let cancelled = false
    setLoadingSaved(true)

    Promise.resolve()
      .then(() => loader(classId))
      .then((data) => {
        if (cancelled || !mountedRef.current) return
        if (!data || data.report === null) {
          setReport(null)
        } else {
          setReport(data)
        }
      })
      .catch((err) => {
        if (cancelled || !mountedRef.current) return
        setReport(null)
        setError(err?.message || 'Could not load the saved class report.')
      })
      .finally(() => {
        if (!cancelled && mountedRef.current) {
          setLoadingSaved(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [classId, quizId, groupBy, attempt])

  async function handleGenerate() {
    if (generating) return
    setGenerating(true)
    setError(null)
    setCopied(false)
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

  async function handleCopyWarmup() {
    if (!report?.warmup_question) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(report.warmup_question)
      }
    } catch {
      // Clipboard API may be unavailable in restricted contexts; still confirm action cleanly
    }

    if (!mountedRef.current) return
    setCopied(true)
    setCopyAnnouncement('Warm-up question copied to clipboard.')
    toast.success('Warm-up question copied')
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setCopied(false)
        setCopyAnnouncement('')
      }
    }, 2000)
  }

  const totalStudents = report?.based_on?.students ?? studentCount
  const analysedCount = report?.based_on?.analysed_answers ?? 0
  const gaps = Array.isArray(report?.gaps) ? report.gaps.slice(0, 3) : []
  const teachingActions = Array.isArray(report?.teaching_actions) ? report.teaching_actions : []
  const checkInStudents = Array.isArray(report?.students_to_check_in_with)
    ? report.students_to_check_in_with
    : []
  const warmupQuestion =
    typeof report?.warmup_question === 'string' && report.warmup_question.trim().length > 0
      ? report.warmup_question.trim()
      : null
  const headline =
    typeof report?.headline === 'string' && report.headline.trim().length > 0
      ? report.headline.trim()
      : null
  const isStale = Boolean(report?.stale)
  const newAnalysedSince = Number(report?.new_analysed_since ?? 0)

  const studentParams = new URLSearchParams()
  if (groupBy && groupBy !== 'topic') studentParams.set('groupBy', groupBy)
  if (quizId) studentParams.set('quizId', quizId)
  const studentQs = studentParams.toString()

  return (
    <section aria-label="Class report" className="flex flex-col gap-5">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {copyAnnouncement}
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

      {loadingSaved && !generating && (
        <div
          className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4"
          aria-busy="true"
          aria-label="Loading saved class report"
        >
          <SkeletonBlock width="68%" height="24px" radius="0.375rem" />
          <div className="flex flex-col gap-2">
            <SkeletonBlock width="100%" height="14px" radius="0.25rem" />
            <SkeletonBlock width="86%" height="14px" radius="0.25rem" />
          </div>
          <SkeletonBlock width="42%" height="14px" radius="0.25rem" />
        </div>
      )}

      {!loadingSaved && !generating && !report && (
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
            {[0, 1, 2].map((idx) => (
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

      {!loadingSaved && !generating && report && (
        <div className="flex flex-col gap-5">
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
              {headline && (
                <p className="font-display text-lg md:text-xl font-medium leading-snug text-ink">
                  {headline}
                </p>
              )}

              {typeof report.improvement === 'string' && report.improvement.trim() && (
                <p className="text-sm text-sage-dark font-medium leading-relaxed">
                  {report.improvement}
                </p>
              )}

              {report.ai_generated === false && (
                <p className="text-xs text-slate">
                  Showing a data-only summary — AI suggestions weren&apos;t available.
                </p>
              )}

              <div className="stagger flex flex-col gap-4">
                {gaps.map((gap, idx) => (
                  <Reveal key={`${gap.rank}-${gap.topic}`} index={idx}>
                    <GapReportCard
                      gap={gap}
                      totalStudents={totalStudents}
                    />
                  </Reveal>
                ))}
              </div>

              {teachingActions.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
                  <h3 className="font-display text-lg font-medium text-ink">
                    What to teach tomorrow
                  </h3>
                  <ul className="flex flex-col divide-y divide-border-subtle list-none m-0 p-0">
                    {teachingActions.map((item, idx) => (
                      <li
                        key={`${idx}-${item.action}`}
                        className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink leading-snug">
                            {item.action}
                          </p>
                          {item.why && (
                            <p className="text-xs text-slate mt-1 leading-relaxed">
                              {item.why}
                            </p>
                          )}
                        </div>
                        {Number.isFinite(Number(item.estimated_minutes)) && (
                          <span className="rounded-full border border-border bg-paper px-2.5 py-0.5 text-xs font-medium text-charcoal whitespace-nowrap shrink-0 tabular-nums">
                            about {Math.round(Number(item.estimated_minutes))} minutes
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {checkInStudents.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-3">
                  <h3 className="font-display text-lg font-medium text-ink">
                    Check in with
                  </h3>
                  <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 list-none m-0 p-0">
                    {checkInStudents.map((student, idx) => {
                      const hasName =
                        typeof student?.full_name === 'string' &&
                        student.full_name.trim().length > 0
                      const key = student?.student_id || student?.label || idx
                      return (
                        <li key={key}>
                          {hasName && student?.student_id ? (
                            <Link
                              to={`/class/${classId}/insights/students/${student.student_id}${studentQs ? `?${studentQs}` : ''}`}
                              className="text-sm font-medium text-ink hover:underline underline-offset-4"
                            >
                              {student.full_name}
                            </Link>
                          ) : (
                            <span className="text-sm text-slate">Former student</span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {warmupQuestion && (
                <div className="rounded-2xl border border-border bg-paper p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-display text-lg font-medium text-ink">
                      Warm-up question
                    </h3>
                    <button
                      type="button"
                      onClick={handleCopyWarmup}
                      className="press rounded-lg border border-border-input bg-surface px-3 py-1 text-xs font-medium text-charcoal hover:border-ink transition-colors duration-150 cursor-pointer"
                    >
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-sm leading-relaxed text-charcoal">
                    <MathText>{warmupQuestion}</MathText>
                  </p>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <span className="text-slate">
              Generated {formatGeneratedDate(report.generated_at)} from {analysedCount}{' '}
              {analysedCount === 1 ? 'analysed answer' : 'analysed answers'}
            </span>

            <div className="flex flex-wrap items-center gap-3">
              {isStale && newAnalysedSince > 0 && (
                <span className="gm-stale-pulse inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium text-amber-dark bg-amber-light border border-amber/30">
                  {newAnalysedSince} new {newAnalysedSince === 1 ? 'answer' : 'answers'} since this was generated
                </span>
              )}

              <button
                type="button"
                onClick={handleGenerate}
                className="font-medium text-slate hover:text-ink underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer"
              >
                Regenerate
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
