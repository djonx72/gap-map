/**
 * ClassDashboardPage — teacher dashboard for a specific class.
 * Displays class header & copyable class code, the Quizzes section,
 * and the question bank with "View insights" and "Add question" actions.
 */
import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import ClassCodeDisplay from '../components/dashboard/ClassCodeDisplay.jsx'
import QuestionCard from '../components/dashboard/QuestionCard.jsx'
import StatusChip from '../components/dashboard/StatusChip.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { getClassById } from '../services/classApi.js'
import { getClassQuestions } from '../services/questionApi.js'
import { listQuizzes, createQuiz } from '../services/quizApi.js'

function formatDueDate(iso) {
  if (!iso) return 'No due date'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'No due date'
  return `Due ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

export default function ClassDashboardPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  const loadClass = useCallback(() => getClassById({ classId: id }), [id])
  const loadQuizzes = useCallback(() => listQuizzes({ classId: id }), [id])
  const loadQuestions = useCallback(() => getClassQuestions({ classId: id }), [id])

  const {
    data: classData,
    loading: classLoading,
    error: classError,
    status: classStatus,
  } = useAsync(loadClass)

  const {
    data: quizzes,
    loading: quizzesLoading,
    error: quizzesError,
  } = useAsync(loadQuizzes, { initialData: [] })

  const {
    data: questions,
    loading: questionsLoading,
    error: questionsError,
  } = useAsync(loadQuestions, { initialData: [] })

  const [showCreateQuiz, setShowCreateQuiz] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDueAt, setNewDueAt] = useState('')
  const [creatingQuiz, setCreatingQuiz] = useState(false)
  const [createQuizError, setCreateQuizError] = useState(null)

  // Redirect back to dashboard if class doesn't exist or isn't owned by this teacher
  useEffect(() => {
    if (classStatus === 404 || classStatus === 403) {
      navigate('/teacher-dashboard', { replace: true })
    }
  }, [classStatus, navigate])

  const handleCreateQuiz = async (e) => {
    e.preventDefault()
    const trimmed = newTitle.trim()
    if (!trimmed) {
      setCreateQuizError('Enter a quiz title.')
      return
    }
    setCreatingQuiz(true)
    setCreateQuizError(null)
    try {
      const dueIso = newDueAt ? new Date(newDueAt).toISOString() : null
      const created = await createQuiz({ class_id: id, title: trimmed, due_at: dueIso })
      navigate(`/class/${id}/quizzes/${created.id}`)
    } catch (err) {
      setCreateQuizError(err.message || 'Could not create quiz.')
      setCreatingQuiz(false)
    }
  }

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

        {/* Quizzes Section */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-display text-xl font-semibold text-ink">
              Quizzes
            </h2>
            <Button
              onClick={() => {
                setShowCreateQuiz((v) => !v)
                setCreateQuizError(null)
              }}
              className="py-2 px-4 text-xs"
            >
              {showCreateQuiz ? 'Cancel' : 'Create quiz'}
            </Button>
          </div>

          {showCreateQuiz && (
            <form
              onSubmit={handleCreateQuiz}
              className="mb-6 p-5 rounded-xl border border-border bg-surface flex flex-col gap-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="quiz-title" className="text-xs font-medium text-charcoal">
                    Quiz title
                  </label>
                  <input
                    id="quiz-title"
                    type="text"
                    maxLength={150}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Week 3 Fractions Check"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="quiz-due" className="text-xs font-medium text-charcoal">
                    Due date (optional)
                  </label>
                  <input
                    id="quiz-due"
                    type="date"
                    value={newDueAt}
                    onChange={(e) => setNewDueAt(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                  />
                </div>
              </div>
              {createQuizError && <ErrorBanner>{createQuizError}</ErrorBanner>}
              <div className="flex justify-end">
                <Button type="submit" loading={creatingQuiz} className="py-2 px-4 text-xs">
                  Create draft quiz
                </Button>
              </div>
            </form>
          )}

          {quizzesError ? (
            <ErrorBanner>Could not load quizzes. Please try again later.</ErrorBanner>
          ) : quizzesLoading ? (
            <div className="flex flex-col gap-3">
              <SkeletonBlock height="72px" radius="0.75rem" />
              <SkeletonBlock height="72px" radius="0.75rem" />
            </div>
          ) : quizzes.length > 0 ? (
            <div className="flex flex-col gap-3">
              {quizzes.map((quiz) => (
                <button
                  key={quiz.id}
                  type="button"
                  onClick={() => navigate(`/class/${id}/quizzes/${quiz.id}`)}
                  className="w-full text-left p-5 rounded-xl border border-border bg-surface hover:border-ink transition-colors duration-150 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 cursor-pointer"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-display text-base font-semibold text-ink truncate">
                        {quiz.title}
                      </span>
                      <StatusChip status={quiz.status} />
                    </div>
                    <p className="text-xs text-slate">
                      {quiz.question_count} {quiz.question_count === 1 ? 'question' : 'questions'} &middot; {formatDueDate(quiz.due_at)}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-ink shrink-0">
                    {quiz.status === 'draft' ? 'Edit quiz' : 'View quiz'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              heading="No quizzes yet"
              body="Create a quiz to group questions for your students."
            />
          )}
        </section>

        {/* Question Bank Section */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-display text-xl font-semibold text-ink">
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
