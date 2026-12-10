import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import Spinner from '../components/common/Spinner.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import TypeBadge from '../components/dashboard/TypeBadge.jsx'
import { getSubmissionStatus, getQuizResults } from '../services/submissionApi.js'

const FAST_POLL_MS = 2000
const SLOW_POLL_MS = 4000
const SLOW_AFTER_MS = 30_000
const MAX_POLL_MS = 180_000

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

export default function QuizResults() {
  const { classId, quizId } = useParams()
  const navigate = useNavigate()

  const [phase, setPhase] = useState('checking') // 'checking' | 'polling' | 'timeout' | 'loading-results' | 'ready' | 'empty' | 'error'
  const [statusData, setStatusData] = useState(null)
  const [results, setResults] = useState([])
  const [error, setError] = useState(null)
  const [retryToken, setRetryToken] = useState(0)

  const startedAtRef = useRef(Date.now())

  const retry = useCallback(() => {
    setError(null)
    setPhase('checking')
    startedAtRef.current = Date.now()
    setRetryToken((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    let timerId = null
    startedAtRef.current = Date.now()

    async function loadFinalResults() {
      setPhase('loading-results')
      try {
        const items = await getQuizResults({ quizId })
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
        const status = await getSubmissionStatus({ quizId })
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

        setPhase('polling')
        const nextInterval = elapsed >= SLOW_AFTER_MS ? SLOW_POLL_MS : FAST_POLL_MS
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
  }, [quizId, retryToken])

  if (phase === 'checking' || phase === 'loading-results') {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col gap-6">
          <div className="flex flex-col items-center gap-3 mb-6">
            <SkeletonBlock width="140px" height="72px" radius="0.75rem" />
            <SkeletonBlock width="180px" height="20px" />
          </div>
          <SkeletonBlock height="180px" radius="0.75rem" />
          <SkeletonBlock height="180px" radius="0.75rem" />
        </main>
      </div>
    )
  }

  if (phase === 'polling') {
    const totalToAnalyse = statusData?.submitted || statusData?.total || 0
    const analysedSoFar = (statusData?.done || 0) + (statusData?.failed || 0)
    const percent = totalToAnalyse > 0
      ? Math.min(100, Math.round((analysedSoFar / totalToAnalyse) * 100))
      : 0

    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main
          className="flex-1 w-full max-w-xl mx-auto px-6 py-16 flex flex-col items-center justify-center text-center"
          aria-live="polite"
        >
          <Spinner color="amber" size={32} />
          <h2 className="font-display text-2xl font-semibold mt-6 mb-2 text-ink">
            Analysing your answers… {analysedSoFar} of {totalToAnalyse}
          </h2>
          <p className="text-sm text-slate mb-8">
            Your answers are saved. Results will appear automatically as soon as analysis finishes.
          </p>
          <div
            className="w-full h-2 rounded-full overflow-hidden bg-slate/20"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div
              className="h-full bg-amber transition-all duration-300 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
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

      <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col">
        <BackLink to={`/student/class/${classId}`} className="mb-8">
          Back to class
        </BackLink>

        {/* Score Summary */}
        <div className="text-center mb-12">
          {summary.percentage !== null ? (
            <>
              <h1 className="font-display font-semibold mb-2 text-[5rem] leading-none text-charcoal">
                {summary.percentage}%
              </h1>
              <p className="text-lg font-medium text-slate">
                {summary.correct} out of {summary.analysed} correct
              </p>
              {hasMissingAnalyses && (
                <p className="text-sm text-slate mt-1">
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

        {/* Question Cards */}
        <div className="flex flex-col gap-6 mb-12">
          {results.map((result, idx) => {
            const isAvailable = result.analysis_available !== false && result.is_correct !== null
            return (
              <div
                key={result.question_id || idx}
                className="bg-white rounded-xl border border-border p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate">
                      Q{idx + 1}.
                    </span>
                    <TypeBadge type={result.question_type} />
                    <span className="text-sm font-medium ml-1 text-slate">
                      {result.topic}
                    </span>
                  </div>

                  {isAvailable ? (
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                        result.is_correct
                          ? 'bg-sage-light text-sage-dark'
                          : 'bg-brick-light text-brick'
                      }`}
                    >
                      {result.is_correct ? 'Correct' : 'Needs review'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-muted-surface text-slate border border-border">
                      Unavailable
                    </span>
                  )}
                </div>

                <h3 className="font-display text-xl font-medium mb-5 text-ink">
                  {result.question_text}
                </h3>

                {/* Your Answer Block */}
                <div className="mb-5 pl-4 py-1 border-l-[3px] border-border">
                  <div className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-slate">
                    Your answer
                  </div>
                  <p className="text-base leading-relaxed text-charcoal whitespace-pre-wrap break-words">
                    {result.student_answer}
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
                      <p className="text-charcoal">{result.explanation}</p>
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
                            {result.root_gap}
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
                          {result.explanation}
                        </p>
                      </div>
                    )}

                    <div className="pt-3 border-t border-border">
                      <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-amber">
                        Suggested next step
                      </h4>
                      <p className="text-sm font-medium leading-relaxed text-charcoal">
                        {getSuggestedNextStep(result)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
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
