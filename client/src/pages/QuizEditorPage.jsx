import MathText from '../components/math/MathText.jsx'
/**
 * QuizEditorPage — teacher page for managing a single quiz.
 * Route: /class/:classId/quizzes/:quizId
 *
 * Allows editing title and due date in any status; adding/removing questions
 * from the class bank when in draft; and publishing, closing, or reopening.
 */
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import ConfirmDialog from '../components/common/ConfirmDialog.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import StatusChip from '../components/dashboard/StatusChip.jsx'
import TypeBadge from '../components/dashboard/TypeBadge.jsx'
import DifficultyBadge from '../components/dashboard/DifficultyBadge.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import { useToast, useDelayedLoading } from '../components/feedback/index.js'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import {
  getQuiz,
  updateQuiz,
  deleteQuiz,
  addQuestionToQuiz,
  removeQuestionFromQuiz,
} from '../services/quizApi.js'
import { getClassQuestions } from '../services/questionApi.js'

function toDateInputValue(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toISOString().slice(0, 10)
}

export default function QuizEditorPage() {
  const { classId, quizId } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()

  const loadQuiz = useCallback(() => getQuiz({ quizId }), [quizId])
  const loadBank = useCallback(() => getClassQuestions({ classId }), [classId])

  const {
    data: quiz,
    loading: quizLoading,
    error: quizError,
    status: quizStatus,
    reload: reloadQuiz,
  } = useAsync(loadQuiz)

  const {
    data: classQuestions,
    loading: bankLoading,
    error: bankError,
  } = useAsync(loadBank, { initialData: [] })

  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [maxAttempts, setMaxAttempts] = useState(1)
  const [showCorrectAfter, setShowCorrectAfter] = useState('closed')
  const [followupsEnabled, setFollowupsEnabled] = useState(true)
  const [savingMeta, setSavingMeta] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [busyQuestionId, setBusyQuestionId] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [savedNotice, setSavedNotice] = useState(false)
  const [deleteQuizOpen, setDeleteQuizOpen] = useState(false)
  const [deletingQuiz, setDeletingQuiz] = useState(false)
  const [deleteQuizError, setDeleteQuizError] = useState(null)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    if (quiz) {
      setTitle(quiz.title || '')
      setDueDate(toDateInputValue(quiz.due_at))
      setMaxAttempts(Number(quiz.max_attempts) || 1)
      setShowCorrectAfter(quiz.show_correct_after || 'closed')
      setFollowupsEnabled(quiz.followups_enabled !== false)
    }
  }, [quiz])

  useEffect(() => {
    if (quizStatus === 404 || quizStatus === 403) {
      navigate(`/class/${classId}`, { replace: true })
    }
  }, [quizStatus, classId, navigate])

  const quizQuestions = useMemo(() => quiz?.questions || [], [quiz])
  const inQuizIds = useMemo(
    () => new Set(quizQuestions.map((q) => q.id)),
    [quizQuestions]
  )
  const availableQuestions = useMemo(
    () => classQuestions.filter((q) => !inQuizIds.has(q.id)),
    [classQuestions, inQuizIds]
  )

  const isDraft = quiz?.status === 'draft'
  useDocumentTitle(quiz?.title ? `${quiz.title} · Quiz` : 'Quiz editor')
  const showQuizSkeleton = useDelayedLoading(quizLoading)
  const showBankSkeleton = useDelayedLoading(bankLoading)

  const handleSaveMeta = async (e) => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setActionError('Title cannot be empty.')
      return
    }
    setSavingMeta(true)
    setActionError(null)
    setSavedNotice(false)
    try {
      const dueIso = dueDate ? new Date(dueDate).toISOString() : null
      const parsedAttempts = Math.min(10, Math.max(1, Math.round(Number(maxAttempts) || 1)))
      await updateQuiz({
        quizId,
        title: trimmed,
        due_at: dueIso,
        max_attempts: parsedAttempts,
        show_correct_after: showCorrectAfter,
        followups_enabled: followupsEnabled,
      })
      await reloadQuiz()
      setSavedNotice(true)
      toast.success('Quiz details saved')
    } catch (err) {
      setActionError(err.message || 'Could not save quiz details.')
    } finally {
      setSavingMeta(false)
    }
  }

  const handleStatusChange = async (nextStatus) => {
    setUpdatingStatus(true)
    setActionError(null)
    setSavedNotice(false)
    try {
      await updateQuiz({ quizId, status: nextStatus })
      await reloadQuiz()
      if (nextStatus === 'published') {
        toast.success('Quiz published', { description: 'Students can now submit answers.' })
      } else if (nextStatus === 'closed') {
        toast.info('Quiz closed', { description: 'New submissions are paused.' })
      }
    } catch (err) {
      setActionError(err.message || 'Could not update quiz status.')
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleAddQuestion = async (questionId) => {
    setBusyQuestionId(questionId)
    setActionError(null)
    try {
      await addQuestionToQuiz({ quizId, question_id: questionId })
      await reloadQuiz()
    } catch (err) {
      setActionError(err.message || 'Could not add question.')
    } finally {
      setBusyQuestionId(null)
    }
  }

  const handleRemoveQuestion = async (questionId) => {
    setBusyQuestionId(questionId)
    setActionError(null)
    try {
      await removeQuestionFromQuiz({ quizId, questionId })
      await reloadQuiz()
    } catch (err) {
      setActionError(err.message || 'Could not remove question.')
    } finally {
      setBusyQuestionId(null)
    }
  }

  const handleConfirmDeleteQuiz = async () => {
    setDeletingQuiz(true)
    setDeleteQuizError(null)
    try {
      await deleteQuiz({ quizId })
      setAnnouncement('Quiz deleted.')
      navigate(`/class/${classId}`, { replace: true })
    } catch (err) {
      setDeleteQuizError(err?.message || 'Could not delete the quiz right now.')
      setDeletingQuiz(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <header className="px-6 py-4 flex items-center justify-between gap-4 border-b border-border bg-surface">
        <BackLink to={`/class/${classId}`}>Back to class</BackLink>
        {quiz && (
          <button
            type="button"
            onClick={() => {
              setDeleteQuizError(null)
              setDeleteQuizOpen(true)
            }}
            className="text-xs font-medium text-slate hover:text-ink underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer bg-transparent border-0 p-0"
          >
            Delete quiz
          </button>
        )}
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-8 md:py-12 flex flex-col gap-10">
        {quizError ? (
          <ErrorBanner>{quizError}</ErrorBanner>
        ) : showQuizSkeleton ? (
          <div className="flex flex-col gap-4">
            <SkeletonBlock index={0} height="140px" radius="1rem" />
            <SkeletonBlock index={1} height="200px" radius="1rem" />
          </div>
        ) : quizLoading || !quiz ? null : (
          <>
            {/* Quiz Header & Metadata Form */}
            <section className="p-6 rounded-2xl border border-border bg-surface flex flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="font-display text-2xl md:text-3xl font-semibold text-ink">
                    {quiz.title}
                  </h1>
                  <StatusChip status={quiz.status} />
                </div>

                <div className="flex items-center gap-2.5">
                  {quiz.status === 'draft' && (
                    <Button
                      onClick={() => handleStatusChange('published')}
                      loading={updatingStatus}
                      disabled={quizQuestions.length === 0}
                      className="py-2 px-4 text-xs"
                    >
                      Publish quiz
                    </Button>
                  )}
                  {quiz.status === 'published' && (
                    <Button
                      variant="secondary"
                      onClick={() => handleStatusChange('closed')}
                      loading={updatingStatus}
                      className="py-2 px-4 text-xs"
                    >
                      Close quiz
                    </Button>
                  )}
                  {quiz.status === 'closed' && (
                    <Button
                      onClick={() => handleStatusChange('published')}
                      loading={updatingStatus}
                      className="py-2 px-4 text-xs"
                    >
                      Reopen quiz
                    </Button>
                  )}
                </div>
              </div>

              {actionError && <ErrorBanner>{actionError}</ErrorBanner>}

              <form onSubmit={handleSaveMeta} className="flex flex-col gap-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="edit-quiz-title" className="text-xs font-medium text-charcoal">
                      Title
                    </label>
                    <input
                      id="edit-quiz-title"
                      type="text"
                      maxLength={150}
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value)
                        setSavedNotice(false)
                      }}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="edit-quiz-due" className="text-xs font-medium text-charcoal">
                      Due date (optional)
                    </label>
                    <input
                      id="edit-quiz-due"
                      type="date"
                      value={dueDate}
                      onChange={(e) => {
                        setDueDate(e.target.value)
                        setSavedNotice(false)
                      }}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="edit-quiz-max-attempts" className="text-xs font-medium text-charcoal">
                      Attempts allowed
                    </label>
                    <select
                      id="edit-quiz-max-attempts"
                      value={maxAttempts}
                      onChange={(e) => {
                        setMaxAttempts(Number(e.target.value))
                        setSavedNotice(false)
                      }}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink tabular-nums"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'attempt' : 'attempts'}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-slate">
                      How many times a student can take this quiz (1–10).
                    </p>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="edit-quiz-show-correct" className="text-xs font-medium text-charcoal">
                      Show correct answers
                    </label>
                    <select
                      id="edit-quiz-show-correct"
                      value={showCorrectAfter}
                      onChange={(e) => {
                        setShowCorrectAfter(e.target.value)
                        setSavedNotice(false)
                      }}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                    >
                      <option value="never">Never</option>
                      <option value="submitted">After a student has used all attempts</option>
                      <option value="closed">When I close the quiz</option>
                    </select>
                    <p className="text-xs text-slate">
                      {showCorrectAfter === 'never'
                        ? 'Correct answers and explanations are never shown to students.'
                        : showCorrectAfter === 'submitted'
                          ? 'Revealed in a student’s results once they have no attempts left.'
                          : 'Revealed in students’ results only after you close the quiz.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 pt-1">
                  <input
                    id="edit-quiz-followups"
                    type="checkbox"
                    checked={followupsEnabled}
                    onChange={(e) => {
                      setFollowupsEnabled(e.target.checked)
                      setSavedNotice(false)
                    }}
                    className="mt-0.5 h-4 w-4 accent-ink cursor-pointer"
                  />
                  <div className="flex flex-col gap-0.5">
                    <label htmlFor="edit-quiz-followups" className="text-xs font-medium text-charcoal cursor-pointer">
                      Follow-up questions
                    </label>
                    <p className="text-xs text-slate">
                      Offer students a few quick prerequisite check questions after a quiz when a gap is found.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Button type="submit" variant="secondary" loading={savingMeta} className="py-2.5 px-4 text-xs">
                    Save details
                  </Button>
                  {savedNotice && (
                    <span className="text-xs font-medium text-sage-dark">Saved</span>
                  )}
                </div>
              </form>

              {!isDraft && (
                <p className="text-xs text-slate border-t border-border-subtle pt-4">
                  {quiz.status === 'published'
                    ? 'This quiz is published. Its questions are read-only so student attempts remain consistent.'
                    : 'This quiz is closed. Its questions are read-only; reopen the quiz to accept new submissions.'}
                </p>
              )}
            </section>

            {/* Questions in this Quiz */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-xl font-semibold text-ink">
                  Quiz questions ({quizQuestions.length})
                </h2>
              </div>

              {quizQuestions.length === 0 ? (
                <EmptyState
                  heading="No questions in this quiz yet"
                  body="Add at least one question from your class question bank before publishing."
                />
              ) : (
                <div className="flex flex-col gap-3">
                  {quizQuestions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rise grid transition-[grid-template-rows,opacity] duration-200 ease-out"
                      style={{
                        '--i': Math.min(idx, 11),
                        gridTemplateRows: busyQuestionId === q.id ? '0fr' : '1fr',
                        opacity: busyQuestionId === q.id ? 0.45 : 1,
                      }}
                    >
                      <div className="overflow-hidden">
                        <div className="p-5 rounded-xl border border-border bg-surface flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-2 flex-wrap">
                              <span className="text-xs font-semibold text-slate tabular-nums">
                                #{idx + 1}
                              </span>
                              <TypeBadge type={q.type} />
                              <DifficultyBadge level={q.difficulty} />
                              <span className="text-xs font-medium text-slate ml-1">
                                {q.topic}
                              </span>
                            </div>
                            <p className="text-sm leading-relaxed text-charcoal">
                              <MathText>{q.content}</MathText>
                            </p>
                          </div>

                          {isDraft && (
                            <Button
                              variant="secondary"
                              loading={busyQuestionId === q.id}
                              onClick={() => handleRemoveQuestion(q.id)}
                              className="py-1.5 px-3 text-xs shrink-0"
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Question Picker (Draft only) */}
            {isDraft && (
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-xl font-semibold text-ink">
                    Add from class question bank
                  </h2>
                  <Button
                    variant="secondary"
                    onClick={() => navigate(`/class/${classId}/create-question`)}
                    className="py-2 px-4 text-xs"
                  >
                    New question
                  </Button>
                </div>

                {bankError ? (
                  <ErrorBanner>Could not load class question bank.</ErrorBanner>
                ) : showBankSkeleton ? (
                  <div className="flex flex-col gap-3">
                    <SkeletonBlock index={0} height="72px" radius="0.75rem" />
                    <SkeletonBlock index={1} height="72px" radius="0.75rem" />
                  </div>
                ) : bankLoading ? null : availableQuestions.length === 0 ? (
                  <p className="text-sm text-slate">
                    {classQuestions.length === 0
                      ? 'This class has no questions yet. Create a question first.'
                      : 'All questions from this class are already in this quiz.'}
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {availableQuestions.map((q) => (
                      <div
                        key={q.id}
                        className="p-5 rounded-xl border border-border bg-white flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-2 flex-wrap">
                            <TypeBadge type={q.type} />
                            <DifficultyBadge level={q.difficulty} />
                            <span className="text-xs font-medium text-slate ml-1">
                              {q.topic}
                            </span>
                          </div>
                          <p className="text-sm leading-relaxed text-charcoal">
                            <MathText>{q.content}</MathText>
                          </p>
                        </div>

                        <Button
                          loading={busyQuestionId === q.id}
                          onClick={() => handleAddQuestion(q.id)}
                          className="py-1.5 px-3.5 text-xs shrink-0"
                        >
                          Add
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      <ConfirmDialog
        open={deleteQuizOpen}
        title="Delete quiz"
        description="This quiz will be hidden from students and analytics. Past submissions are kept in the database."
        confirmLabel="Delete quiz"
        loading={deletingQuiz}
        error={deleteQuizError}
        onConfirm={handleConfirmDeleteQuiz}
        onCancel={() => {
          setDeleteQuizOpen(false)
          setDeleteQuizError(null)
        }}
      />
    </div>
  )
}
