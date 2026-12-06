import { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import TypeBadge from '../components/dashboard/TypeBadge.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import supabase from '../lib/supabaseClient.js'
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
  const { profile, logout } = useAuth()

  const initialResults = Array.isArray(location.state?.results) && location.state.results.length > 0
    ? location.state.results
    : null

  const [results, setResults] = useState(initialResults || [])
  const [loading, setLoading] = useState(!initialResults)
  const [error, setError]     = useState(null)

  const fetchResults = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session) throw new Error('No active session.')

      const fetchedResults = await getQuizResults({
        accessToken: session.access_token,
        classId,
      })
      setResults(fetchedResults || [])
    } catch (err) {
      setError(err.message || 'Could not load your quiz results. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [classId])

  useEffect(() => {
    if (initialResults) {
      setResults(initialResults)
      setLoading(false)
      return
    }
    fetchResults()
  }, [initialResults, fetchResults])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  const name = profile?.full_name ?? ''
  const role = profile?.role ?? 'student'
  const summary = buildSummary(results)

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F6F5F1' }}>
        <DashboardNav userName={name} role={role} onLogout={handleLogout} />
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
      <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F6F5F1' }}>
        <DashboardNav userName={name} role={role} onLogout={handleLogout} />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col items-start gap-4">
          <Link
            to={`/student/class/${classId}`}
            className="text-sm font-medium hover:underline"
            style={{ color: '#8A94A6' }}
          >
            &larr; Back to class
          </Link>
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
      <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F6F5F1' }}>
        <DashboardNav userName={name} role={role} onLogout={handleLogout} />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col items-center justify-center text-center">
          <h2 className="font-display text-2xl font-semibold mb-3" style={{ color: '#16293B' }}>
            No results found
          </h2>
          <p className="text-base mb-8" style={{ color: '#8A94A6' }}>
            We couldn't find any quiz results for this class yet.
          </p>
          <Button onClick={() => navigate(`/student/class/${classId}`)}>
            Back to class
          </Button>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F6F5F1' }}>
      <DashboardNav userName={name} role={role} onLogout={handleLogout} />

      <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-12 flex flex-col">
        <Link
          to={`/student/class/${classId}`}
          className="inline-block mb-8 text-sm font-medium hover:underline"
          style={{ color: '#8A94A6' }}
        >
          &larr; Back to class
        </Link>

        {/* Score Summary */}
        <div className="text-center mb-12">
          <h1
            className="font-display font-semibold mb-2"
            style={{ fontSize: '5rem', lineHeight: '1', color: '#26313D' }}
          >
            {summary.percentage}%
          </h1>
          <p className="text-lg font-medium" style={{ color: '#8A94A6' }}>
            {summary.correct} out of {summary.total} correct
          </p>
        </div>

        {/* Question Cards */}
        <div className="flex flex-col gap-6 mb-12">
          {results.map((result, idx) => (
            <div
              key={result.question_id || idx}
              className="bg-white rounded-xl border p-6 shadow-sm"
              style={{ borderColor: '#E2DED8' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold" style={{ color: '#8A94A6' }}>
                    Q{idx + 1}.
                  </span>
                  <TypeBadge type={result.question_type} />
                  <span className="text-sm font-medium ml-1" style={{ color: '#8A94A6' }}>
                    {result.topic}
                  </span>
                </div>

                <span
                  className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold"
                  style={
                    result.is_correct
                      ? { backgroundColor: '#EDF2EC', color: '#3A6E37' }
                      : { backgroundColor: '#F7E9E7', color: '#C0463E' }
                  }
                >
                  {result.is_correct ? 'Correct' : 'Needs review'}
                </span>
              </div>

              <h3 className="font-display text-xl font-medium mb-5" style={{ color: '#16293B' }}>
                {result.question_text}
              </h3>

              {/* Your Answer Block */}
              <div
                className="mb-5 pl-4 py-1"
                style={{ borderLeft: '3px solid #E2DED8' }}
              >
                <div className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: '#8A94A6' }}>
                  Your answer
                </div>
                <p
                  className="text-base leading-relaxed"
                  style={{ color: '#26313D', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                >
                  {result.student_answer}
                </p>
              </div>

              {/* Feedback Block */}
              {result.is_correct ? (
                <div
                  className="rounded-lg p-4 text-sm leading-relaxed"
                  style={{ backgroundColor: '#EDF2EC', color: '#3A6E37' }}
                >
                  <p className="font-semibold mb-1">Nice work on this one.</p>
                  {result.explanation && (
                    <p style={{ color: '#26313D' }}>{result.explanation}</p>
                  )}
                </div>
              ) : (
                <div
                  className="rounded-lg p-5 flex flex-col gap-4"
                  style={{ backgroundColor: '#F8F9FA', border: '1px solid #EAECEF' }}
                >
                  {result.root_gap && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: '#8A94A6' }}>
                        Area to review
                      </h4>
                      <p className="text-sm font-semibold" style={{ color: '#16293B' }}>
                        {result.root_gap}
                      </p>
                    </div>
                  )}

                  {result.explanation && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: '#8A94A6' }}>
                        Feedback
                      </h4>
                      <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
                        {result.explanation}
                      </p>
                    </div>
                  )}

                  <div
                    className="pt-3 border-t"
                    style={{ borderColor: '#E2DED8' }}
                  >
                    <h4 className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: '#E2963C' }}>
                      Suggested next step
                    </h4>
                    <p className="text-sm font-medium leading-relaxed" style={{ color: '#26313D' }}>
                      {getSuggestedNextStep(result)}
                    </p>
                  </div>
                </div>
              )}

            </div>
          ))}
        </div>

        <div className="flex justify-center border-t pt-8" style={{ borderColor: '#E2DED8' }}>
          <Button onClick={() => navigate('/student-dashboard')}>
            Back to dashboard
          </Button>
        </div>

      </main>
    </div>
  )
}
