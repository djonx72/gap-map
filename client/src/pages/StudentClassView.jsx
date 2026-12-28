import { useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import StatusChip from '../components/dashboard/StatusChip.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useDelayedLoading } from '../components/feedback/index.js'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getClassById } from '../services/classApi.js'
import { listQuizzes } from '../services/quizApi.js'

function formatDueDate(iso) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return `Due ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

export default function StudentClassView() {
  const { id: classId } = useParams()
  const navigate = useNavigate()

  const loadClassData = useCallback(async () => {
    const [classRes, quizzesRes] = await Promise.all([
      getClassById({ classId }),
      listQuizzes({ classId }),
    ])
    return {
      name: classRes.name,
      subject: classRes.subject,
      teacherName: classRes.teacher_name,
      quizzes: quizzesRes || [],
    }
  }, [classId])

  const { data: classData, loading, error, reload: fetchClassData } = useAsync(loadClassData)
  const showSkeleton = useDelayedLoading(loading)
  useDocumentTitle(classData?.name || 'Class quizzes')

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12 md:py-16">
        <BackLink to="/student-dashboard" className="mb-8">
          Back to dashboard
        </BackLink>

        {showSkeleton ? (
          <div>
            <SkeletonBlock index={0} className="h-10 w-1/3 mb-2" />
            <SkeletonBlock index={1} className="h-5 w-1/4 mb-10" />
            <div className="flex flex-col gap-4">
              <SkeletonBlock index={2} height="96px" radius="0.75rem" />
              <SkeletonBlock index={3} height="96px" radius="0.75rem" />
            </div>
          </div>
        ) : loading ? null : error ? (
          <div className="flex flex-col items-start gap-3">
            <ErrorBanner>{error}</ErrorBanner>
            <Button onClick={fetchClassData} variant="secondary">
              Try again
            </Button>
          </div>
        ) : classData ? (
          <div>
            <h1 className="font-display text-4xl md:text-5xl font-semibold mb-2 text-ink">
              {classData.name}
            </h1>
            <p className="text-lg mb-10 text-slate">
              {classData.subject} &middot; Taught by {classData.teacherName}
            </p>

            <h2 className="font-display text-xl font-semibold text-ink mb-4">
              Quizzes
            </h2>

            {classData.quizzes.length === 0 ? (
              <EmptyState
                heading="No quizzes available yet"
                body="Your teacher has not published any quizzes for this class yet."
              />
            ) : (
              <div className="stagger flex flex-col gap-4">
                {classData.quizzes.map((quiz, idx) => {
                  const dueLabel = formatDueDate(quiz.due_at)
                  const isPendingAnalysis = (quiz.pending_count || 0) > 0
                  const isCompleted = Boolean(quiz.completed)
                  const isClosed = quiz.status === 'closed'
                  const hasAnyAnswers = (quiz.submitted_count || quiz.answered_count || 0) > 0
                  const maxAttempts = Number(quiz.max_attempts) || 1
                  const attemptsUsed = Number(quiz.attempts_used) || (isCompleted ? 1 : 0)
                  const canRetake =
                    typeof quiz.can_retake === 'boolean'
                      ? quiz.can_retake && !isClosed
                      : !isClosed && isCompleted && attemptsUsed < maxAttempts
                  const noAttemptsLeft = isCompleted && attemptsUsed >= maxAttempts && !canRetake
                  const attemptSummary =
                    maxAttempts > 1 || attemptsUsed > 0
                      ? `Attempt ${Math.min(attemptsUsed || 1, maxAttempts)} of ${maxAttempts}`
                      : null

                  const row = (
                    <div
                      key={quiz.id}
                      className="lift bg-surface border border-border p-6 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                      style={{ boxShadow: 'var(--shadow-sm)' }}
                    >
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h3 className="font-display text-xl font-semibold text-ink">
                            {quiz.title}
                          </h3>
                          <StatusChip status={quiz.status} />
                        </div>
                        <p className="text-sm text-slate tabular-nums">
                          {quiz.answered_count} of {quiz.question_count} answered
                          {attemptSummary ? ` · ${attemptSummary}` : ''}
                          {dueLabel ? ` · ${dueLabel}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 flex-wrap">
                        {noAttemptsLeft && !isPendingAnalysis && (
                          <span className="text-xs font-medium text-slate">
                            No attempts left
                          </span>
                        )}
                        {isPendingAnalysis ? (
                          <Button
                            onClick={() => navigate(`/student/class/${classId}/quiz/${quiz.id}/results`)}
                            variant="secondary"
                            className="py-2 px-4 text-xs"
                          >
                            <span>Analysing</span>
                            <span className="inline-flex items-center gap-0.5 ml-0.5" aria-hidden="true">
                              {[0, 1, 2].map((d) => (
                                <span
                                  key={d}
                                  className="gm-dot-pulse h-1 w-1 rounded-full bg-amber"
                                  style={{ '--i': d }}
                                />
                              ))}
                            </span>
                          </Button>
                        ) : isCompleted ? (
                          <>
                            <Button
                              onClick={() => navigate(`/student/class/${classId}/quiz/${quiz.id}/results`)}
                              variant="secondary"
                              className="py-2 px-4 text-xs"
                            >
                              View results
                            </Button>
                            {canRetake && (
                              <Button
                                onClick={() => navigate(`/student/class/${classId}/quiz/${quiz.id}`)}
                                variant="primary"
                                className="py-2 px-4 text-xs"
                              >
                                Retake
                              </Button>
                            )}
                          </>
                        ) : !isClosed ? (
                          <Button
                            onClick={() => navigate(`/student/class/${classId}/quiz/${quiz.id}`)}
                            variant="primary"
                            className="py-2 px-4 text-xs"
                          >
                            {hasAnyAnswers ? 'Continue quiz' : 'Start quiz'}
                          </Button>
                        ) : hasAnyAnswers ? (
                          <Button
                            onClick={() => navigate(`/student/class/${classId}/quiz/${quiz.id}/results`)}
                            variant="secondary"
                            className="py-2 px-4 text-xs"
                          >
                            View results
                          </Button>
                        ) : (
                          <span className="text-xs font-medium text-slate">
                            Quiz closed
                          </span>
                        )}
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
            )}
          </div>
        ) : null}
      </main>
    </div>
  )
}
