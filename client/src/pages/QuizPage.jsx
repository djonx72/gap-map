import MathText from '../components/math/MathText.jsx'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import TypeBadge from '../components/dashboard/TypeBadge.jsx'
import DifficultyBadge from '../components/dashboard/DifficultyBadge.jsx'
import Spinner from '../components/common/Spinner.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import MathStepsInput from '../components/quiz/MathStepsInput.jsx'
import ProgressBar from '../components/motion/ProgressBar.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { useReducedMotion } from '../hooks/useReducedMotion.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { takeQuiz } from '../services/quizApi.js'
import { submitQuiz } from '../services/submissionApi.js'

function getDraftKey(quizId) {
  return `gapmap_quiz_draft_${quizId}`
}

function readDraft(quizId) {
  try {
    const raw = sessionStorage.getItem(getDraftKey(quizId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeDraft(quizId, answersMap) {
  try {
    sessionStorage.setItem(getDraftKey(quizId), JSON.stringify(answersMap))
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

function clearDraft(quizId) {
  try {
    sessionStorage.removeItem(getDraftKey(quizId))
  } catch {
    // Ignore
  }
}

export default function QuizPage() {
  const { classId, quizId } = useParams()
  const navigate = useNavigate()
  const reduced = useReducedMotion()

  const loadQuiz = useCallback(() => takeQuiz({ quizId }), [quizId])
  const { data: quizData, loading, error, status: loadStatus, reload: fetchQuiz } = useAsync(loadQuiz)

  const quiz = quizData?.quiz || null
  const attemptNumber = quizData?.attempt_number ?? 1
  const maxAttempts = quizData?.max_attempts ?? 1
  const questions = useMemo(() => quizData?.questions || [], [quizData])
  useDocumentTitle(quiz?.title ? `${quiz.title} · Quiz` : 'Take quiz')

  const [submitError, setSubmitError] = useState(null)
  const [submitConflict, setSubmitConflict] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [direction, setDirection] = useState('initial') // 'initial' | 'forward' | 'back'
  const [answers, setAnswers] = useState(() => readDraft(quizId))
  const [currentAnswer, setCurrentAnswer] = useState('')
  const [validationError, setValidationError] = useState('')
  const [shaking, setShaking] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  const headingRef = useRef(null)
  const hasNavigatedRef = useRef(false)

  // Hydrate currentAnswer from draft when questions finish loading or index changes
  useEffect(() => {
    const q = questions[currentIndex]
    if (q) {
      setCurrentAnswer(answers[q.id] || '')
    }
  }, [questions, currentIndex]) // eslint-disable-line react-hooks/exhaustive-deps

  // Move focus to question heading and announce politely on question change
  useEffect(() => {
    const q = questions[currentIndex]
    if (!q) return
    if (hasNavigatedRef.current) {
      headingRef.current?.focus()
      setAnnouncement(`Question ${currentIndex + 1} of ${questions.length}: ${q.content}`)
    }
  }, [currentIndex, questions])

  const saveCurrentDraft = useCallback(
    (nextValue) => {
      const q = questions[currentIndex]
      if (!q) return answers
      const updated = { ...answers, [q.id]: nextValue }
      setAnswers(updated)
      writeDraft(quizId, updated)
      return updated
    },
    [questions, currentIndex, answers, quizId]
  )

  const triggerShake = useCallback(() => {
    if (reduced) return
    setShaking(false)
    requestAnimationFrame(() => setShaking(true))
  }, [reduced])

  const submitQuizHandler = useCallback(
    async (finalAnswersMap) => {
      setIsSubmitting(true)
      setSubmitError(null)
      setSubmitConflict(false)
      try {
        const finalAnswersArray = Object.entries(finalAnswersMap).map(([qId, aContent]) => ({
          question_id: qId,
          answer_content: aContent,
        }))

        await submitQuiz({
          quiz_id: quizId,
          answers: finalAnswersArray,
          attempt_number: attemptNumber,
        })
        clearDraft(quizId)

        navigate(`/student/class/${classId}/quiz/${quizId}/results?attempt=${attemptNumber}`)
      } catch (err) {
        if (err?.status === 409) {
          setSubmitConflict(true)
          setSubmitError(
            err.message || 'This attempt is no longer available. Return to your class to check your attempts.'
          )
        } else {
          setSubmitError(err.message || 'Failed to submit quiz.')
        }
        setIsSubmitting(false)
      }
    },
    [classId, quizId, attemptNumber, navigate]
  )

  const handlePrevious = useCallback(() => {
    if (currentIndex === 0 || isSubmitting) return
    saveCurrentDraft(currentAnswer)
    setValidationError('')
    hasNavigatedRef.current = true
    setDirection('back')
    setCurrentIndex((idx) => idx - 1)
  }, [currentIndex, isSubmitting, saveCurrentDraft, currentAnswer])

  const handleNext = useCallback(() => {
    if (isSubmitting) return
    if (!currentAnswer.trim()) {
      setValidationError('Write an answer before continuing.')
      triggerShake()
      return
    }

    setValidationError('')
    const updatedAnswers = saveCurrentDraft(currentAnswer)

    if (currentIndex < questions.length - 1) {
      hasNavigatedRef.current = true
      setDirection('forward')
      setCurrentIndex((idx) => idx + 1)
    } else {
      submitQuizHandler(updatedAnswers)
    }
  }, [
    isSubmitting,
    currentAnswer,
    triggerShake,
    saveCurrentDraft,
    currentIndex,
    questions.length,
    submitQuizHandler,
  ])

  const currentQuestion = questions[currentIndex] || null

  // Keyboard shortcuts for MCQ: 1-4 select option, Enter or ArrowRight continues when answered
  useEffect(() => {
    if (!currentQuestion || currentQuestion.type !== 'mcq' || isSubmitting) return undefined

    const onKeyDown = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      const idx = ['1', '2', '3', '4'].indexOf(e.key)
      if (idx !== -1 && Array.isArray(currentQuestion.options) && currentQuestion.options[idx] !== undefined) {
        e.preventDefault()
        setCurrentAnswer(currentQuestion.options[idx])
        setValidationError('')
        return
      }

      if ((e.key === 'ArrowRight' || e.key === 'Enter') && currentAnswer.trim()) {
        // Avoid double-triggering if focus is already on a button and Enter is pressed
        if (e.key === 'Enter' && tag === 'BUTTON') return
        e.preventDefault()
        handleNext()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [currentQuestion, currentAnswer, isSubmitting, handleNext])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper">
        <Spinner color="ink" />
      </div>
    )
  }

  if (error) {
    const isConflict = loadStatus === 409
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-10 flex flex-col items-start gap-4">
          <BackLink to={`/student/class/${classId}`}>Back to class</BackLink>
          <ErrorBanner className="w-full">
            {isConflict ? error || 'No attempts left for this quiz.' : error}
          </ErrorBanner>
          {isConflict ? (
            <Button onClick={() => navigate(`/student/class/${classId}`)} variant="primary">
              Return to class
            </Button>
          ) : (
            <Button onClick={fetchQuiz} variant="secondary">Try again</Button>
          )}
        </main>
      </div>
    )
  }

  if (questions.length === 0) {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-10 flex flex-col items-start gap-4">
          <BackLink to={`/student/class/${classId}`}>Back to class</BackLink>
          <p className="text-center text-lg mt-6 text-slate w-full">
            No questions available for this quiz.
          </p>
        </main>
      </div>
    )
  }

  const isFirst = currentIndex === 0
  const isLast = currentIndex === questions.length - 1

  const renderInput = () => {
    if (currentQuestion.type === 'mcq') {
      return (
        <div className="flex flex-col gap-3">
          {currentQuestion.options.map((opt, i) => {
            const isSelected = currentAnswer === opt
            return (
              <button
                key={i}
                type="button"
                aria-label={opt}
                aria-pressed={isSelected}
                disabled={isSubmitting}
                onClick={() => {
                  setCurrentAnswer(opt)
                  setValidationError('')
                }}
                className={`press lift w-full text-left p-4 rounded-xl border-2 transition-[background-color,border-color,color,transform,box-shadow] duration-150 font-medium text-base cursor-pointer disabled:opacity-70 flex items-center gap-3.5 ${
                  isSelected
                    ? 'bg-ink border-ink text-white'
                    : 'bg-white border-border text-charcoal hover:border-border-input'
                }`}
                style={{ boxShadow: isSelected ? 'var(--shadow-sm)' : 'none' }}
              >
                {/* Animated radio dot */}
                <span
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 rounded-full border-2 flex items-center justify-center transition-colors duration-150 ${
                    isSelected ? 'border-amber bg-amber/20' : 'border-border-input bg-transparent'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full bg-amber"
                    style={{
                      transform: isSelected ? 'scale(1)' : 'scale(0)',
                      transition: reduced ? 'none' : 'transform 180ms var(--ease-spring)',
                    }}
                  />
                </span>

                <span className="flex-1 min-w-0"><MathText>{opt}</MathText></span>

                {i < 4 && (
                  <kbd
                    aria-hidden="true"
                    className={`gm-hover-hint shrink-0 items-center justify-center h-6 w-6 rounded border text-xs font-mono tabular-nums ${
                      isSelected
                        ? 'border-paper/30 bg-paper/10 text-paper'
                        : 'border-border bg-paper text-slate'
                    }`}
                  >
                    {i + 1}
                  </kbd>
                )}
              </button>
            )
          })}

          <p className="gm-hover-hint text-xs text-slate mt-1 items-center gap-1.5">
            Press 1–4 to choose{currentAnswer.trim() ? ' · Enter or → to continue' : ''}
          </p>
        </div>
      )
    }

    if (currentQuestion.type === 'math') {
      return (
        <MathStepsInput
          value={currentAnswer}
          onChange={(val) => {
            setCurrentAnswer(val)
            setValidationError('')
          }}
        />
      )
    }

    const isMultiline = currentQuestion.type === 'long'
    const charCount = currentAnswer.length
    const maxChars = 2000
    const showCounter = charCount > maxChars * 0.85

    return (
      <div className="flex flex-col gap-2">
        {isMultiline ? (
          <textarea
            value={currentAnswer}
            disabled={isSubmitting}
            onChange={(e) => {
              setCurrentAnswer(e.target.value.slice(0, maxChars))
              setValidationError('')
            }}
            placeholder="Type your answer here..."
            className="w-full p-4 bg-white border border-border text-charcoal rounded-lg focus:outline-none focus:ring-2 focus:ring-ink resize-none min-h-[160px]"
          />
        ) : (
          <input
            type="text"
            value={currentAnswer}
            disabled={isSubmitting}
            onChange={(e) => {
              setCurrentAnswer(e.target.value.slice(0, maxChars))
              setValidationError('')
            }}
            placeholder="Type your answer here..."
            className="w-full p-4 bg-white border border-border text-charcoal rounded-lg focus:outline-none focus:ring-2 focus:ring-ink"
          />
        )}

        <div
          className="text-right text-xs text-slate tabular-nums transition-opacity duration-200"
          style={{ opacity: showCounter ? 1 : 0 }}
          aria-hidden={!showCounter}
        >
          {charCount} / {maxChars}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-10 flex flex-col">
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            {quiz?.title && (
              <span className="font-display text-base font-semibold text-ink">
                {quiz.title}
              </span>
            )}
            <span className="text-sm font-medium text-slate tabular-nums">
              {maxAttempts > 1 ? `Attempt ${attemptNumber} of ${maxAttempts} · ` : ''}
              Question {currentIndex + 1} of {questions.length}
            </span>
          </div>
          <ProgressBar
            value={currentIndex + 1}
            max={questions.length}
            tone="amber"
            label="Quiz progress"
            height={6}
          />
        </div>

        <div className="bg-white p-6 md:p-10 rounded-2xl border border-border shadow-sm flex-1 flex flex-col overflow-hidden">
          <div
            key={currentQuestion.id}
            className={`flex-1 flex flex-col ${
              direction === 'forward' ? 'gm-quiz-slide-in' : direction === 'back' ? 'rise' : ''
            }`.trim()}
          >
            <div className="flex items-center gap-3 mb-6">
              <TypeBadge type={currentQuestion.type} />
              <DifficultyBadge level={currentQuestion.difficulty} />
            </div>

            <h1
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-2xl md:text-3xl font-semibold mb-10 leading-snug text-ink outline-none"
            >
              <MathText>{currentQuestion.content}</MathText>
            </h1>

            <div
              onAnimationEnd={() => setShaking(false)}
              className={`flex-1 ${shaking ? 'gm-form-shake' : ''}`.trim()}
            >
              {renderInput()}
              {validationError && (
                <p role="alert" className="mt-2 text-sm font-medium text-brick">
                  {validationError}
                </p>
              )}
              {submitError && (
                <div className="mt-4 flex flex-col items-start gap-3">
                  <ErrorBanner className="w-full">{submitError}</ErrorBanner>
                  {submitConflict && (
                    <BackLink to={`/student/class/${classId}`}>Back to class</BackLink>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-12 flex items-center justify-between pt-6 border-t border-border-subtle">
            {!isFirst ? (
              <Button onClick={handlePrevious} variant="secondary" disabled={isSubmitting}>
                Previous
              </Button>
            ) : (
              <span />
            )}

            <Button
              onClick={handleNext}
              loading={isSubmitting}
              variant={isLast ? 'primary' : 'secondary'}
            >
              {isLast ? (isSubmitting ? 'Submitting…' : 'Submit quiz') : 'Next question'}
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
