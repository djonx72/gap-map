/**
 * ClassDashboardPage — teacher dashboard for a specific class.
 * Displays class header & copyable class code, plus the question bank
 * with "View insights" and "Add question" actions.
 */
import { useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import ClassCodeDisplay from '../components/dashboard/ClassCodeDisplay.jsx'
import QuestionCard from '../components/dashboard/QuestionCard.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { getClassById } from '../services/classApi.js'
import { getClassQuestions } from '../services/questionApi.js'

export default function ClassDashboardPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  const loadClass = useCallback(() => getClassById({ classId: id }), [id])
  const loadQuestions = useCallback(() => getClassQuestions({ classId: id }), [id])

  const {
    data: classData,
    loading: classLoading,
    error: classError,
    status: classStatus,
  } = useAsync(loadClass)

  const {
    data: questions,
    loading: questionsLoading,
    error: questionsError,
  } = useAsync(loadQuestions, { initialData: [] })

  // Redirect back to dashboard if class doesn't exist or isn't owned by this teacher
  useEffect(() => {
    if (classStatus === 404 || classStatus === 403) {
      navigate('/teacher-dashboard', { replace: true })
    }
  }, [classStatus, navigate])

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <header className="px-6 py-4 flex items-center border-b border-border bg-surface">
        <BackLink to="/teacher-dashboard">Back to Dashboard</BackLink>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-8 md:py-12 flex flex-col gap-10">
        <section>
          {classError ? (
            <ErrorBanner>{classError}</ErrorBanner>
          ) : classLoading ? (
            <SkeletonBlock height="120px" radius="1rem" />
          ) : classData ? (
            <ClassCodeDisplay
              name={classData.name}
              subject={classData.subject}
              code={classData.class_code}
            />
          ) : null}
        </section>

        {/* Question Bank Section */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-ink">
              Question bank
            </h2>
            <div className="flex items-center gap-2.5">
              <Button
                variant="secondary"
                onClick={() => navigate(`/class/${id}/insights`)}
                className="py-2 px-4 text-xs"
              >
                View insights
              </Button>
              <Button
                onClick={() => navigate(`/class/${id}/create-question`)}
                className="py-2 px-4 text-xs"
              >
                Add question
              </Button>
            </div>
          </div>

          {questionsError ? (
            <ErrorBanner>Could not load questions. Please try again later.</ErrorBanner>
          ) : questionsLoading ? (
            <div className="flex flex-col gap-3">
              <SkeletonBlock height="80px" radius="0.75rem" />
              <SkeletonBlock height="80px" radius="0.75rem" />
              <SkeletonBlock height="80px" radius="0.75rem" />
            </div>
          ) : questions.length > 0 ? (
            <div className="flex flex-col gap-3">
              {questions.map(q => (
                <QuestionCard key={q.id} {...q} contentPreview={q.content} />
              ))}
            </div>
          ) : (
            <EmptyState
              heading="No questions yet"
              body="Add your first question to start testing your students."
            />
          )}
        </section>
      </main>
    </div>
  )
}
