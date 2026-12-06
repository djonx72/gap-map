import { useCallback } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import TypeBadge from '../components/dashboard/TypeBadge.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { getQuizResults } from '../services/submissionApi.js'

function buildSummary(items) {
  if (!items || items.length === 0) return null
  const correctCount = items.filter(r => r.is_correct).length
  return {
    correct: correctCount,
    total: items.length,
    percentage: Math.round((correctCount / items.length) * 100),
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
  const { id: classId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()

  const initialResults = Array.isArray(location.state?.results) && location.state.results.length > 0
    ? location.state.results
    : null

  const loadResults = useCallback(() => getQuizResults({ classId }), [classId])
  const { data: fetchedResults, loading, error, reload: fetchResults } = useAsync(loadResults, {
    enabled: !initialResults,
    initialData: initialResults || [],
  })

  const results = initialResults || fetchedResults || []
  const summary = buildSummary(results)

  if (loading) {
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

  if (error) {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col items-start gap-4">
          <BackLink to={`/student/class/${classId}`}>Back to class</BackLink>
          <ErrorBanner className="w-full">{error}</ErrorBanner>
          <Button onClick={fetchResults} variant="secondary">
            Try again
          </Button>
        </main>
      </div>
    )
  }

  if (!summary || results.length === 0) {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col items-center justify-center text-center">
          <h2 className="font-display text-2xl font-semibold mb-3 text-ink">
            No results found
          </h2>
          <p className="text-base mb-8 text-slate">
            We couldn&apos;t find any quiz results for this class yet.
          </p>
          <Button onClick={() => navigate(`/student/class/${classId}`)}>
            Back to class
          </Button>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col">
        <BackLink to={`/student/class/${classId}`} className="mb-8">
          Back to class
        </BackLink>

        {/* Score Summary */}
        <div className="text-center mb-12">
          <h1 className="font-display font-semibold mb-2 text-[5rem] leading-none text-charcoal">
            {summary.percentage}%
          </h1>
          <p className="text-lg font-medium text-slate">
            {summary.correct} out of {summary.total} correct
          </p>
        </div>

        {/* Question Cards */}
        <div className="flex flex-col gap-6 mb-12">
          {results.map((result, idx) => (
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

                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                    result.is_correct
                      ? 'bg-sage-light text-sage-dark'
                      : 'bg-brick-light text-brick'
                  }`}
                >
                  {result.is_correct ? 'Correct' : 'Needs review'}
                </span>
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
              {result.is_correct ? (
                <div className="rounded-lg p-4 text-sm leading-relaxed bg-sage-light text-sage-dark">
                  <p className="font-semibold mb-1">Nice work on this one.</p>
                  {result.explanation && (
                    <p className="text-charcoal">{result.explanation}</p>
                  )}
                </div>
              ) : (
                <div className="rounded-lg p-5 flex flex-col gap-4 bg-muted-surface border border-muted-border">
                  {result.root_gap && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-slate">
                        Area to review
                      </h4>
                      <p className="text-sm font-semibold text-ink">
                        {result.root_gap}
                      </p>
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
          ))}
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
