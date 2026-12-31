import MathText from '../components/math/MathText.jsx'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import TypeBadge from '../components/dashboard/TypeBadge.jsx'
import GapLine from '../components/motion/GapLine.jsx'
import CountUp from '../components/motion/CountUp.jsx'
import ScoreRing from '../components/motion/ScoreRing.jsx'
import ProgressBar from '../components/motion/ProgressBar.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getSubmissionStatus, getQuizResults, getQuizAttempts } from '../services/submissionApi.js'
import { getAvailableDiagnostics, startDiagnostic } from '../services/diagnosticApi.js'

const FAST_POLL_MS = 2000
const DELAYED_POLL_MS = 5000
const SLOW_AFTER_MS = 30_000
const MAX_POLL_MS = 180_000
const ANNOUNCE_INTERVAL_MS = 6000

function buildSummary(items) {
  if (!items || items.length === 0) return null
  const analysedItems = items.filter((r) => r.analysis_available !== false && r.is_correct !== null)
  const correctCount = analysedItems.filter((r) => r.is_correct === true).length
  return {
    correct: correctCount,
    analysed: analysedItems.length,
    total: items.length,
    percentage: analysedItems.length > 0
      ? Math.round((correctCount / analysedItems.length) * 100)
      : null,
  }
}

function getSuggestedNextStep(result) {
  if (result.next_step) return result.next_step
  if (result.root_gap) {
    return `Review ${result.root_gap} before attempting more ${result.topic} questions.`
  }
  return `Review the key concepts in ${result.topic} and try another practice problem.`
}

function getRingColor(pct) {
  if (pct >= 80) return 'sage'
  if (pct >= 50) return 'amber'
  return 'brick'
}

function parseAttemptParam(value) {
  if (!value) return undefined
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 10) return undefined
  return n
}

function formatAttemptScore(score) {
  return score === null || score === undefined ? '—' : `${score}%`
}

export default function QuizResults() {
  useDocumentTitle('Quiz results')
  const { classId, quizId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedAttempt = parseAttemptParam(searchParams.get('attempt'))

  const [phase, setPhase] = useState('checking') // 'checking' | 'polling' | 'timeout' | 'loading-results' | 'ready' | 'empty' | 'error'
  const [statusData, setStatusData] = useState(null)
  const [attempts, setAttempts] = useState([])
  const [isDelayed, setIsDelayed] = useState(false)
  const [results, setResults] = useState([])
  const [followups, setFollowups] = useState([])
  const [startingConceptId, setStartingConceptId] = useState(null)
  const [followupError, setFollowupError] = useState(null)
  const [error, setError] = useState(null)
  const [retryToken, setRetryToken] = useState(0)
  const [pollAnnouncement, setPollAnnouncement] = useState('')

  const startedAtRef = useRef(Date.now())
  const lastAnnouncedAtRef = useRef(0)
  const lastAnnouncedCountRef = useRef(-1)

  const activeAttempt =
    selectedAttempt ??
    statusData?.attempt_number ??
    (attempts.length > 0 ? attempts[attempts.length - 1].attempt_number : undefined)

  const handleSelectAttempt = useCallback(
    (num) => {
      const next = new URLSearchParams(searchParams)
      next.set('attempt', String(num))
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const retry = useCallback(() => {
    setError(null)
    setIsDelayed(false)
    setPhase('checking')
    startedAtRef.current = Date.now()
    lastAnnouncedAtRef.current = 0
    lastAnnouncedCountRef.current = -1
    setRetryToken((n) => n + 1)
  }, [])

  useEffect(() => {
    if (phase !== 'ready') {
      setFollowups([])
      return undefined
    }
    let cancelled = false
    Promise.resolve()
      .then(() => getAvailableDiagnostics({ quizId }))
      .then((res) => {
        if (cancelled) return
        if (res?.followups_enabled === false) {
          setFollowups([])
          return
        }
        setFollowups(Array.isArray(res?.origins) ? res.origins : [])
      })
      .catch(() => {
        if (!cancelled) setFollowups([])
      })
    return () => {
      cancelled = true
    }
  }, [phase, quizId])

  const handleOpenFollowup = async (origin) => {
    if (origin.session_id) {
      navigate(`/student/class/${classId}/quiz/${quizId}/follow-up/${origin.session_id}`)
      return
    }
    setStartingConceptId(origin.concept_id)
    setFollowupError(null)
    try {
      const started = await startDiagnostic({ quiz_id: quizId, concept_id: origin.concept_id })
      if (started?.session_id) {
        navigate(`/student/class/${classId}/quiz/${quizId}/follow-up/${started.session_id}`)
      }
    } catch (err) {
      setFollowupError(err?.message || 'Could not start the follow-up right now.')
    } finally {
      setStartingConceptId(null)
    }
  }

  useEffect(() => {
    let cancelled = false
    Promise.resolve()
      .then(() => getQuizAttempts({ quizId }))
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setAttempts(list)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAttempts([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [quizId, retryToken, phase === 'ready']) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false
    let timerId = null
    startedAtRef.current = Date.now()

    async function loadFinalResults() {
      setPhase('loading-results')
      try {
        const items = await getQuizResults({
          quizId,
          ...(selectedAttempt !== undefined ? { attempt: selectedAttempt } : {}),
        })
        if (cancelled) return
        const safeItems = Array.isArray(items) ? items : []
        setResults(safeItems)
        setPhase(safeItems.length > 0 ? 'ready' : 'empty')
      } catch (err) {
        if (cancelled) return
        setError(err?.message || 'Failed to load quiz results.')
        setPhase('error')
      }
    }

    async function poll() {
      try {
        const status = await getSubmissionStatus({
          quizId,
          ...(selectedAttempt !== undefined ? { attempt: selectedAttempt } : {}),
        })
        if (cancelled) return
        setStatusData(status)

        if (!status || status.submitted === 0) {
          setPhase('empty')
          return
        }

        if (status.completed) {
          await loadFinalResults()
          return
        }

        const elapsed = Date.now() - startedAtRef.current
        if (elapsed >= MAX_POLL_MS) {
          setPhase('timeout')
          return
        }

        const delayedNow = Boolean(status.delayed) || elapsed >= SLOW_AFTER_MS
        setIsDelayed(delayedNow)

        const total = status.submitted || status.total || 0
        const done = (status.done || 0) + (status.failed || 0)
        const now = Date.now()
        if (
          done !== lastAnnouncedCountRef.current &&
          (lastAnnouncedAtRef.current === 0 || now - lastAnnouncedAtRef.current >= ANNOUNCE_INTERVAL_MS)
        ) {
          lastAnnouncedAtRef.current = now
          lastAnnouncedCountRef.current = done
          setPollAnnouncement(
            delayedNow
              ? "Your answers are saved. Analysis is taking longer than usual. We'll finish it automatically."
              : `Analysing your answers: ${done} of ${total} complete.`
          )
        }

        setPhase('polling')
        const nextInterval = delayedNow ? DELAYED_POLL_MS : FAST_POLL_MS
        timerId = setTimeout(poll, nextInterval)
      } catch (err) {
        if (cancelled) return
        setError(err?.message || 'Failed to check quiz analysis status.')
        setPhase('error')
      }
    }

    poll()

    return () => {
      cancelled = true
      if (timerId) clearTimeout(timerId)
    }
  }, [quizId, selectedAttempt, retryToken])

  if (phase === 'checking' || phase === 'loading-results') {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col gap-6">
          <div className="flex flex-col items-center gap-3 mb-6">
            <SkeletonBlock index={0} width="136px" height="136px" radius="9999px" />
            <SkeletonBlock index={1} width="180px" height="20px" />
          </div>
          <SkeletonBlock index={2} height="180px" radius="0.75rem" />
          <SkeletonBlock index={3} height="180px" radius="0.75rem" />
        </main>
      </div>
    )
  }

  if (phase === 'polling') {
    const totalToAnalyse = statusData?.submitted || statusData?.total || 0
    const analysedSoFar = (statusData?.done || 0) + (statusData?.failed || 0)
    const ratio = totalToAnalyse > 0 ? Math.min(1, analysedSoFar / totalToAnalyse) : 0

    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-xl mx-auto px-6 py-16 flex flex-col items-center justify-center text-center">
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {pollAnnouncement}
          </div>

          <GapLine
            progress={ratio}
            d="M4 22 H62 C78 22 86 42 104 42 C122 42 130 10 148 10 H206"
            viewBox="0 0 210 52"
            strokeWidth={2.5}
            className="w-52 h-12 text-amber"
            ariaLabel={`Analysis progress ${Math.round(ratio * 100)}%`}
          />

          {isDelayed ? (
            <>
              <h2 className="font-display text-2xl font-semibold mt-6 mb-3 text-ink">
                Your answers are saved
              </h2>
              <p className="text-base text-slate leading-relaxed mb-3 max-w-md">
                Your answers are saved. Analysis is taking longer than usual. We&apos;ll finish it automatically.
              </p>
              <p className="text-sm text-slate mb-8 max-w-md">
                You can leave this page and return later — your results will appear automatically when ready.
              </p>
              <div className="w-full max-w-md mb-8">
                <ProgressBar
                  value={analysedSoFar}
                  max={totalToAnalyse || 1}
                  tone="amber"
                  label="Analysis progress"
                  height={8}
                />
              </div>
              <Button
                variant="secondary"
                onClick={() => navigate(`/student/class/${classId}`)}
              >
                Back to class
              </Button>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-semibold mt-6 mb-2 text-ink tabular-nums">
                <CountUp
                  value={analysedSoFar}
                  prefix="Analysing your answers… "
                  suffix={` of ${totalToAnalyse}`}
                />
              </h2>
              <p className="text-sm text-slate mb-8 max-w-md">
                Your answers are saved. Results will appear automatically as soon as analysis finishes.
              </p>
              <ProgressBar
                value={analysedSoFar}
                max={totalToAnalyse || 1}
                tone="amber"
                label="Analysis progress"
                height={8}
              />
            </>
          )}
        </main>
      </div>
    )
  }

  if (phase === 'timeout') {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-xl mx-auto px-6 py-16 flex flex-col items-center justify-center text-center">
          <h2 className="font-display text-2xl font-semibold mb-3 text-ink">
            Still working on your results
          </h2>
          <p className="text-base mb-8 text-slate leading-relaxed">
            This is taking longer than usual. You can leave this page. Your results will be waiting in your class.
          </p>
          <Button onClick={() => navigate(`/student/class/${classId}`)}>
            Back to class
          </Button>
        </main>
      </div>
    )
  }

  if (phase === 'error') {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col items-start gap-4">
          <BackLink to={`/student/class/${classId}`}>Back to class</BackLink>
          <ErrorBanner className="w-full">{error}</ErrorBanner>
          <Button onClick={retry} variant="secondary">
            Try again
          </Button>
        </main>
      </div>
    )
  }

  const summary = buildSummary(results)

  if (phase === 'empty' || !summary || results.length === 0) {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col items-center justify-center text-center">
          <h2 className="font-display text-2xl font-semibold mb-3 text-ink">
            No results found
          </h2>
          <p className="text-base mb-8 text-slate">
            We couldn&apos;t find any results for this quiz yet.
          </p>
          <Button onClick={() => navigate(`/student/class/${classId}`)}>
            Back to class
          </Button>
        </main>
      </div>
    )
  }

  const hasMissingAnalyses = summary.analysed < summary.total

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="rise flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col">
        <BackLink to={`/student/class/${classId}`} className="mb-8">
          Back to class
        </BackLink>

        {/* Attempt switcher & score comparison */}
        {attempts.length > 1 && (
          <div className="mb-8 p-4 rounded-xl border border-border bg-surface flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Switch attempt">
              {attempts.map((a) => {
                const isActive = a.attempt_number === activeAttempt
                return (
                  <button
                    key={a.attempt_number}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleSelectAttempt(a.attempt_number)}
                    className={`press px-3 py-1.5 rounded-full text-xs font-medium border transition-colors duration-150 cursor-pointer tabular-nums ${
                      isActive
                        ? 'bg-ink border-ink text-white'
                        : 'bg-paper border-border-input text-charcoal hover:border-ink'
                    }`}
                  >
                    Attempt {a.attempt_number} ({formatAttemptScore(a.score)})
                  </button>
                )
              })}
            </div>
            <p className="text-xs text-slate tabular-nums">
              {attempts
                .map((a) => `Attempt ${a.attempt_number}: ${formatAttemptScore(a.score)}`)
                .join(' → ')}
            </p>
          </div>
        )}

        {/* Score Summary with ScoreRing */}
        <div className="text-center mb-12 flex flex-col items-center">
          {summary.percentage !== null ? (
            <>
              <ScoreRing
                value={summary.percentage}
                size={136}
                strokeWidth={8}
                color={getRingColor(summary.percentage)}
                label="Score"
                className="mb-4"
              />
              <h1 className="sr-only">Quiz score: {summary.percentage}%</h1>
              <p className="text-lg font-medium text-slate tabular-nums">
                {summary.correct} out of {summary.analysed} correct
              </p>
              {hasMissingAnalyses && (
                <p className="text-sm text-slate mt-1 tabular-nums">
                  Score based on {summary.analysed} of {summary.total} analysed answers
                </p>
              )}
            </>
          ) : (
            <>
              <h1 className="font-display text-3xl font-semibold mb-2 text-ink">
                Analysis unavailable
              </h1>
              <p className="text-base text-slate">
                We couldn&apos;t analyse these answers right now. Your responses have been saved.
              </p>
            </>
          )}
        </div>

        {/* Optional follow-up diagnostic card (only after analysis completes) */}
        {followups.length > 0 && (
          <section className="mb-10 rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Want to find out exactly where this starts?
              </h2>
              <p className="text-sm text-slate mt-0.5">
                A few quick questions.
              </p>
            </div>
            {followupError && <ErrorBanner>{followupError}</ErrorBanner>}
            <ul className="flex flex-col divide-y divide-border-subtle list-none m-0 p-0">
              {followups.map((origin) => {
                const finished = origin.session_status === 'finished'
                const active = origin.session_status === 'active'
                return (
                  <li key={origin.concept_id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{origin.name}</p>
                      {finished && origin.conclusion?.headline && (
                        <p className="text-xs text-slate mt-0.5">{origin.conclusion.headline}</p>
                      )}
                    </div>
                    <Button
                      variant="secondary"
                      loading={startingConceptId === origin.concept_id}
                      onClick={() => handleOpenFollowup(origin)}
                      className="py-1.5 px-3.5 text-xs shrink-0"
                    >
                      {finished ? 'View summary' : active ? 'Continue' : 'Start'}
                    </Button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {/* Question Cards (first 8 stagger in, rest instant) */}
        <div className="stagger flex flex-col gap-6 mb-12">
          {results.map((result, idx) => {
            const isAvailable = result.analysis_available !== false && result.is_correct !== null
            const card = (
              <div
                key={result.question_id || idx}
                className="bg-white rounded-xl border border-border p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate tabular-nums">
                      Q{idx + 1}.
                    </span>
                    <TypeBadge type={result.question_type} />
                    <span className="text-sm font-medium ml-1 text-slate">
                      {result.topic}
                    </span>
                  </div>

                  {/* Distinct by tint, label, AND shape */}
                  {isAvailable ? (
                    result.is_correct ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sage-light text-sage-dark border border-sage-border">
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="M3.2 8.4l3.1 3.1 6.5-6.8"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        Correct
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-brick-light text-brick border border-brick/30">
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="M8 3L13.5 12.5H2.5L8 3Z"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinejoin="round"
                          />
                          <path d="M8 6.5V9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                        Needs review
                      </span>
                    )
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-muted-surface text-slate border border-border">
                      Unavailable
                    </span>
                  )}
                </div>

                <h3 className="font-display text-xl font-medium mb-5 text-ink">
                  <MathText>{result.question_text}</MathText>
                </h3>

                {/* Your Answer Block */}
                <div className="mb-5 pl-4 py-1 border-l-[3px] border-border">
                  <div className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-slate">
                    Your answer
                  </div>
                  <p className="text-base leading-relaxed text-charcoal whitespace-pre-wrap break-words">
                    <MathText>{result.student_answer}</MathText>
                  </p>
                </div>

                {/* Feedback Block */}
                {!isAvailable ? (
                  <p className="text-sm text-slate italic">
                    Analysis unavailable for this question
                  </p>
                ) : result.is_correct ? (
                  <div className="rounded-lg p-4 text-sm leading-relaxed bg-sage-light text-sage-dark">
                    <p className="font-semibold mb-1">Nice work on this one.</p>
                    {result.explanation && (
                      <p className="text-charcoal"><MathText>{result.explanation}</MathText></p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg p-5 flex flex-col gap-4 bg-muted-surface border border-muted-border">
                    {(result.root_gap || result.concept_name) && (
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-slate">
                          Area to review
                        </h4>
                        {result.root_gap && (
                          <p className="text-sm font-semibold text-ink">
                            <MathText>{result.root_gap}</MathText>
                          </p>
                        )}
                        {result.concept_name && (
                          <p className="text-xs text-slate mt-1">
                            Concept: {result.concept_name}
                          </p>
                        )}
                      </div>
                    )}

                    {result.explanation && (
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-slate">
                          Feedback
                        </h4>
                        <p className="text-sm leading-relaxed text-charcoal">
                          <MathText>{result.explanation}</MathText>
                        </p>
                      </div>
                    )}

                    <div className="pt-3 border-t border-border">
                      <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-amber-dark">
                        Suggested next step
                      </h4>
                      <p className="text-sm font-medium leading-relaxed text-charcoal">
                        <MathText>{getSuggestedNextStep(result)}</MathText>
                      </p>
                    </div>
                  </div>
                )}

                {/* Revealed correct answer / question explanation (only when backend allows it) */}
                {(result.correct_answer || result.question_explanation) && (
                  <div className="mt-4 rounded-lg p-4 border border-border bg-paper flex flex-col gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate">
                      Correct answer
                    </h4>
                    {result.correct_answer && (
                      <p className="text-sm font-semibold text-ink">
                        <MathText>{result.correct_answer}</MathText>
                      </p>
                    )}
                    {result.question_explanation && (
                      <p className="text-sm leading-relaxed text-charcoal">
                        <MathText>{result.question_explanation}</MathText>
                      </p>
                    )}
                  </div>
                )}
              </div>
            )

            return idx < 8 ? (
              <Reveal key={result.question_id || idx} index={idx}>
                {card}
              </Reveal>
            ) : (
              card
            )
          })}
        </div>

        <div className="flex justify-center border-t border-border pt-8">
          <Button onClick={() => navigate('/student-dashboard')}>
            Back to dashboard
          </Button>
        </div>
      </main>
    </div>
  )
}
