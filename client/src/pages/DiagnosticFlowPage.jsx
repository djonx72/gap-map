import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import Spinner from '../components/common/Spinner.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import ProgressBar from '../components/motion/ProgressBar.jsx'
import MathText from '../components/math/MathText.jsx'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getDiagnostic, answerDiagnostic } from '../services/diagnosticApi.js'

export default function DiagnosticFlowPage() {
  useDocumentTitle('Follow-up check')
  const { classId, quizId, sessionId } = useParams()
  const navigate = useNavigate()

  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState(null)
  const [validationError, setValidationError] = useState('')

  const resultsPath = `/student/class/${classId}/quiz/${quizId}/results`

  const loadSession = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getDiagnostic({ sessionId })
      setSession(data)
      setAnswer('')
    } catch (err) {
      setError(err?.message || 'Could not load your follow-up session right now.')
    } finally {
      setLoading(false)
    }
  }, [sessionId])

  useEffect(() => {
    loadSession()
  }, [loadSession])

  const handleSubmit = async (e) => {
    e?.preventDefault()
    if (!session?.step || submitting) return
    if (!answer.trim()) {
      setValidationError('Choose or type an answer before continuing.')
      return
    }
    setValidationError('')
    setError(null)
    setSubmitting(true)
    try {
      const updated = await answerDiagnostic({
        sessionId,
        step_order: session.step.step_order,
        answer: answer.trim(),
      })
      setSession(updated)
      setAnswer('')
    } catch (err) {
      setError(err?.message || 'Could not check your answer right now. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 flex flex-col items-center justify-center gap-3 px-6">
          <Spinner color="ink" />
          <p className="text-sm text-slate">Loading your follow-up…</p>
        </main>
      </div>
    )
  }

  if (!session && error) {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-2xl mx-auto px-6 py-12 flex flex-col items-start gap-4">
          <BackLink to={resultsPath}>Back to results</BackLink>
          <ErrorBanner className="w-full">{error}</ErrorBanner>
          <Button variant="secondary" onClick={loadSession}>
            Retry
          </Button>
        </main>
      </div>
    )
  }

  if (session?.status === 'finished') {
    const conclusion = session.conclusion || {}
    const hasThreshold =
      conclusion.status === 'found_prerequisite' &&
      conclusion.threshold_concept_id &&
      conclusion.threshold_concept_name

    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-2xl mx-auto px-6 py-12 flex flex-col gap-6">
          <BackLink to={resultsPath}>Back to results</BackLink>

          <section className="rounded-2xl border border-border bg-surface p-8 flex flex-col gap-5">
            {hasThreshold ? (
              <>
                <h1 className="font-display text-2xl md:text-3xl font-semibold text-ink leading-snug">
                  It looks like the tricky part is {conclusion.threshold_concept_name}. Here&apos;s what to practise.
                </h1>
                {conclusion.partial && (
                  <p className="text-sm text-slate leading-relaxed">
                    We ran out of questions, so this is our best guess.
                  </p>
                )}
                {Array.isArray(conclusion.also_shaky_names) && conclusion.also_shaky_names.length > 0 && (
                  <p className="text-sm text-slate">
                    Also worth checking: {conclusion.also_shaky_names.join(', ')}.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    to={`/practice?conceptId=${encodeURIComponent(conclusion.threshold_concept_id)}`}
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover transition-colors"
                  >
                    Practise this
                  </Link>
                  <Button variant="secondary" onClick={() => navigate(resultsPath)}>
                    Back to results
                  </Button>
                </div>
              </>
            ) : conclusion.status === 'origin_itself' ? (
              <>
                <h1 className="font-display text-2xl font-semibold text-ink">
                  Your foundation looks solid
                </h1>
                <p className="text-sm text-slate leading-relaxed">
                  {conclusion.headline || 'The tricky part seems to be this topic itself rather than an earlier step.'}
                </p>
                <div>
                  <Button variant="secondary" onClick={() => navigate(resultsPath)}>
                    Back to results
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h1 className="font-display text-2xl font-semibold text-ink">
                  We couldn&apos;t narrow this down just yet
                </h1>
                <p className="text-sm text-slate leading-relaxed">
                  That&apos;s completely okay. Head back to your results to review this topic and try again later.
                </p>
                <div>
                  <Button variant="secondary" onClick={() => navigate(resultsPath)}>
                    Back to results
                  </Button>
                </div>
              </>
            )}
          </section>
        </main>
      </div>
    )
  }

  const step = session?.step
  const question = step?.question
  const currentNum = step?.step_order ?? ((session?.progress?.answered ?? 0) + 1)
  const maxNum = session?.progress?.max ?? 6

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-2xl mx-auto px-6 py-10 flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <BackLink to={resultsPath}>Back to results</BackLink>
          <span className="text-sm font-medium text-slate tabular-nums">
            Question {currentNum} of up to {maxNum}
          </span>
        </div>

        <ProgressBar
          value={currentNum}
          max={maxNum}
          tone="amber"
          label="Follow-up progress"
          height={6}
        />

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-border bg-surface p-6 md:p-8 flex flex-col gap-6"
        >
          {submitting ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <Spinner color="ink" />
              <p className="text-sm font-medium text-slate">
                Preparing your next question…
              </p>
            </div>
          ) : question ? (
            <>
              <h1 className="font-display text-xl md:text-2xl font-semibold text-ink leading-snug">
                <MathText>{question.content}</MathText>
              </h1>

              {question.type === 'mcq' && Array.isArray(question.options) ? (
                <div className="flex flex-col gap-2.5">
                  {question.options.map((opt, idx) => {
                    const selected = answer === opt
                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setAnswer(opt)
                          setValidationError('')
                        }}
                        className={`w-full text-left p-4 rounded-xl border-2 text-sm font-medium cursor-pointer transition-colors ${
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
                  onChange={(e) => {
                    setAnswer(e.target.value)
                    setValidationError('')
                  }}
                  placeholder="Type your answer…"
                  className="w-full px-4 py-3 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                />
              )}

              {validationError && (
                <p role="alert" className="text-xs font-medium text-brick">
                  {validationError}
                </p>
              )}

              {error && (
                <ErrorBanner className="flex flex-wrap items-center justify-between gap-2">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    className="text-xs font-semibold underline underline-offset-2 cursor-pointer text-brick bg-transparent border-0 p-0"
                  >
                    Retry
                  </button>
                </ErrorBanner>
              )}

              <div className="flex justify-end pt-2 border-t border-border-subtle">
                <Button type="submit" disabled={submitting}>
                  Continue
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate">No question is ready right now.</p>
          )}
        </form>
      </main>
    </div>
  )
}
