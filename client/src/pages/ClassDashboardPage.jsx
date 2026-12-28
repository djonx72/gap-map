/**
 * ClassDashboardPage — teacher dashboard for a specific class.
 * Displays class header & copyable class code, the Quizzes section,
 * and the question bank with "View insights" and "Add question" actions.
 */
import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import ClassCodeDisplay from '../components/dashboard/ClassCodeDisplay.jsx'
import SystemHealthPanel from '../components/dashboard/SystemHealthPanel.jsx'
import QuestionCard from '../components/dashboard/QuestionCard.jsx'
import StatusChip from '../components/dashboard/StatusChip.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import EditClassModal from '../components/dashboard/EditClassModal.jsx'
import EditQuestionModal from '../components/dashboard/EditQuestionModal.jsx'
import GenerateQuestionsModal from '../components/dashboard/GenerateQuestionsModal.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import ConfirmDialog from '../components/common/ConfirmDialog.jsx'
import SegmentedControl from '../components/common/SegmentedControl.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useToast } from '../components/feedback/index.js'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import {
  getClassById,
  updateClass,
  deleteClass,
  removeStudent,
} from '../services/classApi.js'
import {
  getClassQuestions,
  updateQuestion,
  deleteQuestion,
  duplicateQuestion,
} from '../services/questionApi.js'
import { listQuizzes, createQuiz, deleteQuiz } from '../services/quizApi.js'
import { getRoster } from '../services/insightsApi.js'

const TAB_OPTIONS = [
  { id: 'work', label: 'Questions & quizzes' },
  { id: 'students', label: 'Students' },
]

const ROSTER_QUIZ_CHIP_STYLES = {
  completed: {
    label: 'Completed',
    className: 'bg-sage-light text-sage-dark border border-sage-border',
  },
  overdue: {
    label: 'Overdue',
    className: 'bg-brick-light text-brick border border-brick/30',
  },
  in_progress: {
    label: 'In progress',
    className: 'bg-amber-light text-amber-dark border border-amber/40',
  },
  not_started: {
    label: 'Not started',
    className: 'bg-transparent text-charcoal border border-slate',
  },
}

function getRosterQuizChip(quiz) {
  if (quiz.completed) return ROSTER_QUIZ_CHIP_STYLES.completed
  if (quiz.overdue) return ROSTER_QUIZ_CHIP_STYLES.overdue
  if ((quiz.submitted_count ?? 0) > 0) return ROSTER_QUIZ_CHIP_STYLES.in_progress
  return ROSTER_QUIZ_CHIP_STYLES.not_started
}

function formatJoinedDate(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return `Joined ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

function formatDueDate(iso) {
  if (!iso) return 'No due date'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'No due date'
  return `Due ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

export default function ClassDashboardPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { toast } = useToast()

  const [activeTab, setActiveTab] = useState('work')
  const [showGenerateModal, setShowGenerateModal] = useState(false)

  const loadClass = useCallback(() => getClassById({ classId: id }), [id])
  const loadQuizzes = useCallback(() => listQuizzes({ classId: id }), [id])
  const loadQuestions = useCallback(() => getClassQuestions({ classId: id }), [id])
  const loadRoster = useCallback(() => getRoster({ classId: id }), [id])

  const {
    data: classData,
    loading: classLoading,
    error: classError,
    status: classStatus,
    reload: reloadClass,
  } = useAsync(loadClass)

  const {
    data: quizzes,
    loading: quizzesLoading,
    error: quizzesError,
    reload: reloadQuizzes,
  } = useAsync(loadQuizzes, { initialData: [] })

  const {
    data: questions,
    loading: questionsLoading,
    error: questionsError,
    reload: reloadQuestions,
  } = useAsync(loadQuestions, { initialData: [] })

  const {
    data: roster,
    loading: rosterLoading,
    error: rosterError,
    reload: reloadRoster,
  } = useAsync(loadRoster, { enabled: activeTab === 'students' })

  const [showCreateQuiz, setShowCreateQuiz] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDueAt, setNewDueAt] = useState('')
  const [creatingQuiz, setCreatingQuiz] = useState(false)
  const [createQuizError, setCreateQuizError] = useState(null)

  // Live announcements & notices
  const [announcement, setAnnouncement] = useState('')
  const [questionWarning, setQuestionWarning] = useState(null)
  const [questionActionError, setQuestionActionError] = useState(null)

  // Class edit & delete state
  const [editClassOpen, setEditClassOpen] = useState(false)
  const [deleteClassOpen, setDeleteClassOpen] = useState(false)
  const [deletingClass, setDeletingClass] = useState(false)
  const [deleteClassError, setDeleteClassError] = useState(null)

  // Question edit, duplicate & delete state
  const [editingQuestion, setEditingQuestion] = useState(null)
  const [duplicatingQuestionId, setDuplicatingQuestionId] = useState(null)
  const [deletingQuestionTarget, setDeletingQuestionTarget] = useState(null)
  const [deletingQuestion, setDeletingQuestion] = useState(false)
  const [deleteQuestionError, setDeleteQuestionError] = useState(null)

  // Quiz delete state
  const [deletingQuizTarget, setDeletingQuizTarget] = useState(null)
  const [deletingQuiz, setDeletingQuiz] = useState(false)
  const [deleteQuizError, setDeleteQuizError] = useState(null)

  // Roster remove student state
  const [removingStudentTarget, setRemovingStudentTarget] = useState(null)
  const [removingStudent, setRemovingStudent] = useState(false)
  const [removeStudentError, setRemoveStudentError] = useState(null)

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
      toast.success('Draft quiz created')
      navigate(`/class/${id}/quizzes/${created.id}`)
    } catch (err) {
      setCreateQuizError(err.message || 'Could not create quiz.')
      setCreatingQuiz(false)
    }
  }

  const handleSaveClass = async (patch) => {
    await updateClass({ classId: id, ...patch })
    await reloadClass()
    setAnnouncement('Class details updated.')
    toast.success('Class details updated')
  }

  const handleConfirmDeleteClass = async () => {
    setDeletingClass(true)
    setDeleteClassError(null)
    try {
      await deleteClass({ classId: id })
      setAnnouncement('Class deleted.')
      toast.info('Class deleted')
      navigate('/teacher-dashboard', { replace: true })
    } catch (err) {
      setDeleteClassError(err?.message || 'Could not delete the class right now.')
      setDeletingClass(false)
    }
  }

  const handleSaveQuestion = async (questionId, patch) => {
    await updateQuestion({ questionId, patch })
    await reloadQuestions()
    setAnnouncement('Question updated.')
    toast.success('Question saved')
  }

  const handleDuplicateQuestion = async (question) => {
    setDuplicatingQuestionId(question.id)
    setQuestionActionError(null)
    try {
      await duplicateQuestion({ questionId: question.id })
      await reloadQuestions()
      setAnnouncement('Question duplicated.')
      toast.success('Question duplicated')
    } catch (err) {
      setQuestionActionError(err?.message || 'Could not duplicate the question right now.')
      throw err
    } finally {
      setDuplicatingQuestionId(null)
    }
  }

  const handleConfirmDeleteQuestion = async () => {
    if (!deletingQuestionTarget) return
    setDeletingQuestion(true)
    setDeleteQuestionError(null)
    try {
      const result = await deleteQuestion({ questionId: deletingQuestionTarget.id })
      setDeletingQuestionTarget(null)
      setQuestionWarning(result?.warning || null)
      await Promise.all([reloadQuestions(), reloadQuizzes()])
      setAnnouncement(
        result?.warning
          ? `Question deleted. ${result.warning}`
          : 'Question deleted.'
      )
    } catch (err) {
      setDeleteQuestionError(err?.message || 'Could not delete the question right now.')
    } finally {
      setDeletingQuestion(false)
    }
  }

  const handleConfirmDeleteQuiz = async () => {
    if (!deletingQuizTarget) return
    setDeletingQuiz(true)
    setDeleteQuizError(null)
    try {
      await deleteQuiz({ quizId: deletingQuizTarget.id })
      setDeletingQuizTarget(null)
      await reloadQuizzes()
      setAnnouncement('Quiz deleted.')
    } catch (err) {
      setDeleteQuizError(err?.message || 'Could not delete the quiz right now.')
    } finally {
      setDeletingQuiz(false)
    }
  }

  const handleConfirmRemoveStudent = async () => {
    if (!removingStudentTarget) return
    setRemovingStudent(true)
    setRemoveStudentError(null)
    try {
      await removeStudent({ classId: id, studentId: removingStudentTarget.id })
      const removedName = removingStudentTarget.full_name || 'Student'
      setRemovingStudentTarget(null)
      await reloadRoster()
      setAnnouncement(`${removedName} removed from class.`)
    } catch (err) {
      setRemoveStudentError(err?.message || 'Could not remove the student right now.')
    } finally {
      setRemovingStudent(false)
    }
  }

  useDocumentTitle(classData?.name || 'Class dashboard')

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <header className="px-6 py-4 flex items-center justify-between gap-4 border-b border-border bg-surface">
        <BackLink to="/teacher-dashboard">Back to Dashboard</BackLink>
        {classData && (
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setEditClassOpen(true)}
              className="text-xs font-medium text-slate hover:text-ink underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer bg-transparent border-0 p-0"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteClassError(null)
                setDeleteClassOpen(true)
              }}
              className="text-xs font-medium text-slate hover:text-ink underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer bg-transparent border-0 p-0"
            >
              Delete class
            </button>
          </div>
        )}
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

        {classData && (
          <SystemHealthPanel
            classId={id}
            initialHashOpen={location.hash === '#system-health'}
          />
        )}

        <div className="flex items-center">
          <SegmentedControl
            options={TAB_OPTIONS}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Class view"
            size="md"
          />
        </div>

        {activeTab === 'students' ? (
          <section key="tab-students" aria-label="Students" className="rise">
            <h2 className="font-display text-xl font-semibold text-ink mb-6">
              Students
            </h2>

            {rosterError ? (
              <ErrorBanner className="flex flex-wrap items-center justify-between gap-3">
                <span>{rosterError}</span>
                <button
                  type="button"
                  onClick={reloadRoster}
                  className="text-sm font-semibold underline underline-offset-2 cursor-pointer text-brick"
                >
                  Try again
                </button>
              </ErrorBanner>
            ) : rosterLoading ? (
              <div className="flex flex-col gap-3" aria-busy="true">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="p-5 rounded-xl border border-border bg-surface flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <SkeletonBlock width="160px" height="18px" radius="0.25rem" />
                      <SkeletonBlock width="110px" height="14px" radius="0.25rem" />
                    </div>
                    <div className="flex gap-2">
                      <SkeletonBlock width="120px" height="24px" radius="9999px" />
                      <SkeletonBlock width="120px" height="24px" radius="9999px" />
                    </div>
                  </div>
                ))}
              </div>
            ) : !roster?.students?.length ? (
              <EmptyState
                heading="No students have joined yet. Share the class code."
                body="Once students join using the class code above, they and their quiz progress will appear here."
              />
            ) : (
              <div className="stagger flex flex-col gap-3">
                {roster.students.map((student, idx) => {
                  const row = (
                    <div
                      key={student.id}
                      className="p-5 rounded-xl border border-border bg-surface flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          to={`/class/${id}/insights/students/${student.id}`}
                          className="text-sm font-semibold text-ink hover:underline underline-offset-4"
                        >
                          {student.full_name}
                        </Link>
                        <div className="flex items-center gap-4">
                          <span className="text-xs text-slate">
                            {formatJoinedDate(student.joined_at)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRemoveStudentError(null)
                              setRemovingStudentTarget(student)
                            }}
                            className="text-xs font-medium text-slate hover:text-ink underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer bg-transparent border-0 p-0"
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      {Array.isArray(student.quizzes) && student.quizzes.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {student.quizzes.map((quiz) => {
                            const chip = getRosterQuizChip(quiz)
                            return (
                              <span
                                key={quiz.quiz_id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${chip.className}`}
                              >
                                <span>{quiz.title}:</span>
                                <span>{chip.label}</span>
                              </span>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                  return idx < 12 ? (
                    <Reveal key={student.id} index={idx}>
                      {row}
                    </Reveal>
                  ) : (
                    row
                  )
                })}
              </div>
            )}
          </section>
        ) : (
          <div key="tab-work" className="rise flex flex-col gap-10">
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
            <div className="stagger flex flex-col gap-3">
              {quizzes.map((quiz, idx) => {
                const row = (
                  <div
                    key={quiz.id}
                    className="lift w-full p-5 rounded-xl border border-border bg-surface hover:border-ink transition-[border-color,transform,box-shadow] duration-150 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/class/${id}/quizzes/${quiz.id}`)}
                      className="flex-1 text-left flex flex-col gap-1 min-w-0 bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-display text-base font-semibold text-ink truncate">
                          {quiz.title}
                        </span>
                        <StatusChip status={quiz.status} />
                      </div>
                      <p className="text-xs text-slate tabular-nums">
                        {quiz.question_count} {quiz.question_count === 1 ? 'question' : 'questions'} &middot; {formatDueDate(quiz.due_at)}
                      </p>
                    </button>
                    <div className="flex items-center gap-4 shrink-0">
                      <Link
                        to={`/class/${id}/quizzes/${quiz.id}`}
                        className="text-xs font-semibold text-ink hover:underline underline-offset-4"
                      >
                        {quiz.status === 'draft' ? 'Edit quiz' : 'View quiz'}
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteQuizError(null)
                          setDeletingQuizTarget(quiz)
                        }}
                        className="text-xs font-medium text-slate hover:text-ink underline-offset-4 hover:underline transition-colors duration-150 cursor-pointer bg-transparent border-0 p-0"
                      >
                        Delete quiz
                      </button>
                    </div>
                  </div>
                )
                return idx < 12 ? (
                  <Reveal key={quiz.id} index={idx}>
                    {row}
                  </Reveal>
                ) : (
                  row
                )
              })}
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
            <div className="flex items-center gap-2.5 flex-wrap">
              <Button
                variant="secondary"
                onClick={() => navigate(`/class/${id}/insights`)}
                className="py-2 px-4 text-xs"
              >
                View insights
              </Button>
              <Button
                variant="secondary"
                onClick={() => setShowGenerateModal(true)}
                className="py-2 px-4 text-xs"
              >
                Generate with AI
              </Button>
              <Button
                onClick={() => navigate(`/class/${id}/create-question`)}
                className="py-2 px-4 text-xs"
              >
                Add question
              </Button>
            </div>
          </div>

          {questionWarning && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-amber/40 bg-amber-light px-4 py-3 text-xs font-medium text-amber-dark flex items-center justify-between gap-3"
            >
              <span>{questionWarning}</span>
              <button
                type="button"
                onClick={() => setQuestionWarning(null)}
                className="text-xs font-semibold underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0 text-amber-dark shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {questionActionError && (
            <ErrorBanner className="mb-4">{questionActionError}</ErrorBanner>
          )}

          {questionsError ? (
            <ErrorBanner>Could not load questions. Please try again later.</ErrorBanner>
          ) : questionsLoading ? (
            <div className="flex flex-col gap-3">
              <SkeletonBlock height="80px" radius="0.75rem" />
              <SkeletonBlock height="80px" radius="0.75rem" />
              <SkeletonBlock height="80px" radius="0.75rem" />
            </div>
          ) : questions.length > 0 ? (
            <div className="stagger flex flex-col gap-3">
              {questions.map((q, idx) => {
                const card = (
                  <QuestionCard
                    key={q.id}
                    {...q}
                    contentPreview={q.content}
                    duplicating={duplicatingQuestionId === q.id}
                    onEdit={() => {
                      setQuestionActionError(null)
                      setEditingQuestion(q)
                    }}
                    onDuplicate={() => handleDuplicateQuestion(q).catch(() => {})}
                    onDelete={() => {
                      setDeleteQuestionError(null)
                      setDeletingQuestionTarget(q)
                    }}
                  />
                )
                return idx < 12 ? (
                  <Reveal key={q.id} index={idx}>
                    {card}
                  </Reveal>
                ) : (
                  card
                )
              })}
            </div>
          ) : (
            <EmptyState
              heading="No questions yet"
              body="Add your first question to start testing your students."
            />
          )}
        </section>
          </div>
        )}
      </main>

      <EditClassModal
        open={editClassOpen}
        classData={classData}
        onSave={handleSaveClass}
        onClose={() => setEditClassOpen(false)}
      />

      <ConfirmDialog
        open={deleteClassOpen}
        title="Delete class"
        description="Students lose access. Results are kept but hidden."
        confirmLabel="Delete class"
        requireTypedText={classData?.name || ''}
        typedInputLabel={classData ? `Type "${classData.name}" to confirm` : 'Type the class name to confirm'}
        loading={deletingClass}
        error={deleteClassError}
        onConfirm={handleConfirmDeleteClass}
        onCancel={() => {
          setDeleteClassOpen(false)
          setDeleteClassError(null)
        }}
      />

      <EditQuestionModal
        open={Boolean(editingQuestion)}
        question={editingQuestion}
        classSubject={classData?.subject}
        classLevel={classData?.class_level}
        onSave={handleSaveQuestion}
        onDuplicateInstead={handleDuplicateQuestion}
        onClose={() => setEditingQuestion(null)}
      />

      <GenerateQuestionsModal
        open={showGenerateModal}
        onClose={() => setShowGenerateModal(false)}
        classId={id}
        classSubject={classData?.subject}
        classLevel={classData?.class_level}
        draftQuizzes={(quizzes || []).filter((q) => q.status === 'draft')}
        onSaved={() => {
          reloadQuestions()
          reloadQuizzes()
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingQuestionTarget)}
        title="Delete question"
        description="This question will be hidden from students and analytics. Past answers are kept in the database."
        confirmLabel="Delete question"
        loading={deletingQuestion}
        error={deleteQuestionError}
        onConfirm={handleConfirmDeleteQuestion}
        onCancel={() => {
          setDeletingQuestionTarget(null)
          setDeleteQuestionError(null)
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingQuizTarget)}
        title="Delete quiz"
        description="This quiz will be hidden from students and analytics. Past submissions are kept in the database."
        confirmLabel="Delete quiz"
        loading={deletingQuiz}
        error={deleteQuizError}
        onConfirm={handleConfirmDeleteQuiz}
        onCancel={() => {
          setDeletingQuizTarget(null)
          setDeleteQuizError(null)
        }}
      />

      <ConfirmDialog
        open={Boolean(removingStudentTarget)}
        title={removingStudentTarget ? `Remove ${removingStudentTarget.full_name}?` : 'Remove student?'}
        description="They lose access now but can rejoin with the class code. Their past answers are kept."
        confirmLabel="Remove student"
        loading={removingStudent}
        error={removeStudentError}
        onConfirm={handleConfirmRemoveStudent}
        onCancel={() => {
          setRemovingStudentTarget(null)
          setRemoveStudentError(null)
        }}
      />
    </div>
  )
}
