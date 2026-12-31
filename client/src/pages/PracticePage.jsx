import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import ProgressBar from '../components/motion/ProgressBar.jsx'
import MathText from '../components/math/MathText.jsx'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import {
  getPracticeRecommendations,
  startPractice,
  getPracticeSession,
  getPracticeHint,
  submitPracticeAnswer,
  reportPracticeItem,
} from '../services/practiceApi.js'

const LEVEL_WORDS = {
  strong: 'Strong',
  developing: 'Getting there',
  gap: 'Worth working on',
  not_enough_data: 'Just getting started',
}

function levelWord(level) {
  return LEVEL_WORDS[level] ?? 'Just getting started'
}

export default function PracticePage() {
  useDocumentTitle('Practice')
  const { sessionId: routeSessionId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const conceptIdParam = (searchParams.get('conceptId') ?? '').trim()

  const [view, setView] = useState('loading') // 'loading' | 'recommendations' | 'active' | 'summary' | 'error'
  const [recommendations, setRecommendations] = useState([])
  const [recHint, setRecHint] = useState('')
  const [session, setSession] = useState(null)
  const [summary, setSummary] = useState(null)
  const [answer, setAnswer] = useState('')
  const [validationError, setValidationError] = useState('')
  const [hintText, setHintText] = useState(null)
  const [hintLoading, setHintLoading] = useState(false)
  const [hintShown, setHintShown] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [ungradedCount, setUngradedCount] = useState(0)
  const [reported, setReported] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [error, setError] = useState(null)
  const [errorStatus, setErrorStatus] = useState(null)
  const [activeConceptId, setActiveConceptId] = useState(conceptIdParam || null)

  const startedConceptRef = useRef(null)

  const loadRecommendations = useCallback(async () => {
    setView('loading')
    setError(null)
    setErrorStatus(null)
    try {
      const data = await getPracticeRecommendations()
      setRecommendations(Array.isArray(data?.recommendations) ? data.recommendations : [])
      setRecHint(data?.hint || '')
      setView('recommendations')
    } catch (err) {
      setError(err?.message || 'Could not load practice suggestions right now.')
      setErrorStatus(err?.status ?? null)
      setView('error')
    }
  }, [])

  const handleStartConcept = useCallback(
    async (conceptId) => {
      setActiveConceptId(conceptId)
      setView('loading')
      setError(null)
      setErrorStatus(null)
      setFeedback(null)
      setHintText(null)
      setHintShown(false)
      setAnswer('')
      setReported(false)
      setUngradedCount(0)
      try {
        const data = await startPractice({ concept_id: conceptId })
        if (data?.status === 'finished') {
          setSummary(data)
          setSession(null)
          setView('summary')
          return
        }
        setSession(data)
        setView('active')
        if (data?.session_id) {
          navigate(`/practice/${data.session_id}`, { replace: true })
        }
      } catch (err) {
        setError(err?.message || 'Could not start practice right now.')
        setErrorStatus(err?.status ?? null)
        setView('error')
      }
    },
    [navigate]
  )

  const handleResumeSession = useCallback(async (id) => {
    setView('loading')
    setError(null)
    setErrorStatus(null)
    setFeedback(null)
    setHintText(null)
    setHintShown(false)
    setAnswer('')
    setReported(false)
    try {
      const data = await getPracticeSession({ sessionId: id })
      if (data?.status === 'finished') {
        setSummary(data)
        setSession(null)
        setView('summary')
      } else {
        setSession(data)
        setView('active')
      }
    } catch (err) {
      setError(err?.message || 'Could not load your practice session right now.')
      setErrorStatus(err?.status ?? null)
      setView('error')
    }
  }, [])

  useEffect(() => {
    if (routeSessionId) {
      handleResumeSession(routeSessionId)
      return
    }
    if (conceptIdParam) {
      if (startedConceptRef.current === conceptIdParam) return
      startedConceptRef.current = conceptIdParam
      handleStartConcept(conceptIdParam)
      return
    }
    loadRecommendations()
  }, [routeSessionId, conceptIdParam, handleResumeSession, handleStartConcept, loadRecommendations])

  const handleShowHint = async () => {
    if (!session?.session_id || hintLoading || hintShown) return
    setHintLoading(true)
    try {
      const data = await getPracticeHint({ sessionId: session.session_id })
      setHintText(data?.hint || 'Take your time and check each step carefully.')
      setHintShown(true)
    } catch {
      setHintText('Hints are unavailable right now — give it your best try.')
      setHintShown(true)
    } finally {
      setHintLoading(false)
    }
  }

  const handleSubmitAnswer = async (e) => {
    e?.preventDefault()
    if (!session || submitting || feedback) return
    if (!answer.trim()) {
      setValidationError('Choose or write an answer before checking.')
      return
    }
    setValidationError('')
    setError(null)
    setErrorStatus(null)
    setSubmitting(true)
    try {
      const res = await submitPracticeAnswer({
        sessionId: session.session_id,
        step_order: session.step_order,
        answer: answer.trim(),
      })
      if (res?.verdict === 'ungraded') {
        setUngradedCount((c) => c + 1)
      }
      setFeedback(res)
    } catch (err) {
      setError(err?.message || 'Could not check your answer right now. Please try again.')
      setErrorStatus(err?.status ?? null)
    } finally {
      setSubmitting(false)
    }
  }

  const handleNext = () => {
    if (!feedback) return
    if (feedback.summary) {
      setSummary(feedback.summary)
      setSession(null)
      setFeedback(null)
      setView('summary')
      return
    }
    if (feedback.next) {
      setSession(feedback.next)
      setFeedback(null)
      setAnswer('')
      setHintText(null)
      setHintShown(false)
      setReported(false)
      setError(null)
    }
  }

  const handleReportItem = async () => {
    const itemId = session?.item?.id
    if (!itemId || reporting || reported) return
    setReporting(true)
    try {
      await reportPracticeItem({ itemId, reason: 'Student reported a problem during practice.' })
      setReported(true)
    } catch {
      setReported(false)
    } finally {
      setReporting(false)
    }
  }

  const handleRetry = () => {
    if (routeSessionId) handleResumeSession(routeSessionId)
    else if (activeConceptId) handleStartConcept(activeConceptId)
    else loadRecommendations()
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-2xl mx-auto px-6 py-10 md:py-14 flex flex-col gap-6">
        <BackLink to="/student-dashboard">Back to dashboard</BackLink>

        {view === 'loading' && (
          <div className="flex flex-col gap-4" aria-busy="true">
            <SkeletonBlock index={0} height="28px" width="220px" radius="0.5rem" />
            <SkeletonBlock index={1} height="160px" radius="1rem" />
          </div>
        )}

        {view === 'error' && (
          <div className="flex flex-col items-start gap-4">
            <ErrorBanner className="w-full">{error}</ErrorBanner>
            <div className="flex items-center gap-3">
              {errorStatus !== 429 && (
                <Button variant="secondary" onClick={handleRetry}>
                  Retry
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => {
                  startedConceptRef.current = null
                  setSearchParams({}, { replace: true })
                  navigate('/practice', { replace: true })
                }}
              >
                View suggestions
              </Button>
            </div>
          </div>
        )}

        {view === 'recommendations' && (
          <section className="flex flex-col gap-6">
            <div>
              <h1 className="font-display text-3xl font-semibold text-ink">
                Practice
              </h1>
              <p className="text-sm text-slate mt-1">
                Short, calm sets to build confidence one concept at a time.
              </p>
            </div>

            {recommendations.length === 0 ? (
              <EmptyState
                heading="No practice suggestions yet"
                body={recHint || 'Take a quiz first and we will suggest concepts to practise here.'}
              />
            ) : (
              <div className="flex flex-col gap-3">
                {recommendations.map((rec) => (
                  <div
                    key={rec.concept_id}
                    className="rounded-2xl border border-border bg-surface p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-lg font-semibold text-ink">
                        {rec.name}
                      </h2>
                      <p className="text-sm text-slate mt-0.5">{rec.reason}</p>
                    </div>
                    <Button onClick={() => handleStartConcept(rec.concept_id)} className="py-2 px-4 text-xs shrink-0">
                      Start
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {view === 'active' && session?.item && (
          <section className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-slate tabular-nums">
                Question {session.step_order} of {session.total}
              </span>
              {!hintShown && !feedback && (
                <button
                  type="button"
                  onClick={handleShowHint}
                  disabled={hintLoading}
                  className="text-xs font-medium text-amber-dark hover:underline underline-offset-4 cursor-pointer bg-transparent border-0 p-0 disabled:opacity-60"
                >
                  {hintLoading ? 'Loading hint…' : 'Show hint'}
                </button>
              )}
            </div>

            <ProgressBar
              value={session.step_order}
              max={session.total || 1}
              tone="amber"
              label="Practice progress"
              height={6}
            />

            <form
              onSubmit={handleSubmitAnswer}
              className="rounded-2xl border border-border bg-surface p-6 md:p-8 flex flex-col gap-5"
            >
              <h1 className="font-display text-xl md:text-2xl font-semibold text-ink leading-snug">
                <MathText>{session.item.content}</MathText>
              </h1>

              {hintShown && hintText && (
                <div className="rounded-xl border border-amber/30 bg-amber-light px-4 py-3 text-sm text-amber-dark">
                  <span className="font-semibold">Hint: </span>
                  <MathText>{hintText}</MathText>
                </div>
              )}

              {session.item.type === 'mcq' && Array.isArray(session.item.options) ? (
                <div className="flex flex-col gap-2.5">
                  {session.item.options.map((opt, idx) => {
                    const selected = answer === opt
                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-pressed={selected}
                        disabled={Boolean(feedback) || submitting}
                        onClick={() => {
                          setAnswer(opt)
                          setValidationError('')
                        }}
                        className={`w-full text-left p-4 rounded-xl border-2 text-sm font-medium cursor-pointer transition-colors disabled:cursor-default ${
                          selected
                            ? 'bg-ink border-ink text-white'
                            : 'bg-white border-border text-charcoal hover:border-border-input'
                        }`}
                      >
                        <MathText>{opt}</MathText>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  value={answer}
                  disabled={Boolean(feedback) || submitting}
                  onChange={(e) => {
                    setAnswer(e.target.value)
                    setValidationError('')
                  }}
                  placeholder="Type your answer…"
                  className="w-full px-4 py-3 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink disabled:bg-paper"
                />
              )}

              {validationError && (
                <p role="alert" className="text-xs font-medium text-amber-dark">
                  {validationError}
                </p>
              )}

              {error && (
                <ErrorBanner className="flex flex-wrap items-center justify-between gap-2">
                  <span>{error}</span>
                  {errorStatus === 503 && (
                    <button
                      type="button"
                      onClick={handleSubmitAnswer}
                      className="text-xs font-semibold underline underline-offset-2 cursor-pointer text-brick bg-transparent border-0 p-0"
                    >
                      Retry
                    </button>
                  )}
                </ErrorBanner>
              )}

              {!feedback && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle">
                  <button
                    type="button"
                    onClick={handleReportItem}
                    disabled={reporting || reported}
                    className="text-xs text-slate hover:text-ink underline-offset-4 hover:underline cursor-pointer bg-transparent border-0 p-0 disabled:opacity-60"
                  >
                    {reported ? 'Thanks — problem reported' : 'Report a problem with this question'}
                  </button>
                  <Button type="submit" loading={submitting} disabled={submitting}>
                    Check answer
                  </Button>
                </div>
              )}

              {feedback && (
                <div
                  className={`rounded-xl p-5 flex flex-col gap-3 border ${
                    feedback.verdict === 'correct'
                      ? 'bg-sage-light border-sage-border text-sage-dark'
                      : 'bg-paper border-border text-charcoal'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    {feedback.verdict === 'correct' ? (
                      <>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path d="M3.2 8.4l3.1 3.1 6.5-6.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>Nice work — correct!</span>
                      </>
                    ) : feedback.verdict === 'incorrect' ? (
                      <>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
                          <path d="M8 5.2v3.4M8 10.8h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                        <span>Not quite — let&apos;s look at it together</span>
                      </>
                    ) : (
                      <>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
                          <path d="M6.2 6.5a2 2 0 1 1 2.7 1.85c-.55.25-.9.6-.9 1.15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                        </svg>
                        <span>We couldn&apos;t check that answer automatically</span>
                      </>
                    )}
                  </div>

                  {feedback.correct_answer && (
                    <p className="text-sm text-ink">
                      <span className="font-semibold">Correct answer: </span>
                      <MathText>{feedback.correct_answer}</MathText>
                    </p>
                  )}

                  {feedback.explanation && (
                    <p className="text-sm leading-relaxed text-charcoal">
                      <MathText>{feedback.explanation}</MathText>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleReportItem}
                      disabled={reporting || reported}
                      className="text-xs text-slate hover:text-ink underline-offset-4 hover:underline cursor-pointer bg-transparent border-0 p-0"
                    >
                      {reported ? 'Thanks — problem reported' : 'Report a problem with this question'}
                    </button>
                    <Button type="button" onClick={handleNext}>
                      {feedback.summary ? 'See summary' : 'Next question'}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </section>
        )}

        {view === 'summary' && summary && (
          <section className="rounded-2xl border border-border bg-surface p-8 flex flex-col gap-5 text-center items-center">
            <h1 className="font-display text-3xl font-semibold text-ink tabular-nums">
              You got {summary.correct} of {summary.total}
            </h1>
            <p className="text-sm text-slate max-w-md">
              {summary.encouragement || 'Every answer helps you build a stronger foundation.'}
            </p>
            <div className="rounded-xl border border-border-subtle bg-paper px-5 py-3 text-sm text-charcoal">
              <span className="font-medium">{summary.concept_name}: </span>
              <span>{levelWord(summary.profile_level_before)}</span>
              <span aria-hidden="true"> → </span>
              <span className="font-semibold">{levelWord(summary.profile_level_after)}</span>
            </div>
            {ungradedCount > 0 && (
              <p className="text-xs text-slate max-w-md">
                {ungradedCount === 1
                  ? 'One answer could not be checked automatically, so it was not counted against you.'
                  : `${ungradedCount} answers could not be checked automatically, so they were not counted against you.`}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {activeConceptId && (
                <Button onClick={() => handleStartConcept(activeConceptId)}>
                  Practise again
                </Button>
              )}
              <Button variant="secondary" onClick={() => navigate('/student-dashboard')}>
                Back to dashboard
              </Button>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
