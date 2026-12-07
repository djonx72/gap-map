import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import TypeBadge from '../components/dashboard/TypeBadge.jsx'
import DifficultyBadge from '../components/dashboard/DifficultyBadge.jsx'
import Spinner from '../components/common/Spinner.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import MathStepsInput from '../components/quiz/MathStepsInput.jsx'
import { useAsync } from '../hooks/useAsync.js'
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

  const loadQuiz = useCallback(() => takeQuiz({ quizId }), [quizId])
  const { data: quizData, loading, error, reload: fetchQuiz } = useAsync(loadQuiz)

  const quiz = quizData?.quiz || null
  const questions = quizData?.questions || []

  const [submitError, setSubmitError] = useState(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [answers, setAnswers] = useState(() => readDraft(quizId))
  const [currentAnswer, setCurrentAnswer] = useState('')
  const [validationError, setValidationError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Hydrate currentAnswer from draft when questions finish loading or index changes
  useEffect(() => {
    const q = questions[currentIndex]
    if (q) {
      setCurrentAnswer(answers[q.id] || '')
    }
  }, [questions, currentIndex]) // eslint-disable-line react-hooks/exhaustive-deps

  const saveCurrentDraft = (nextValue) => {
    const q = questions[currentIndex]
    if (!q) return answers
    const updated = { ...answers, [q.id]: nextValue }
    setAnswers(updated)
    writeDraft(quizId, updated)
    return updated
  }

  const handlePrevious = () => {
    if (currentIndex === 0) return
    saveCurrentDraft(currentAnswer)
    setValidationError('')
    setCurrentIndex(currentIndex - 1)
  }

  const handleNext = () => {
    if (!currentAnswer.trim()) {
      setValidationError('Write an answer before continuing.')
      return
    }

    setValidationError('')
    const updatedAnswers = saveCurrentDraft(currentAnswer)

    if (currentIndex < questions.length - 1) {
      setCurrentIndex(currentIndex + 1)
    } else {
      submitQuizHandler(updatedAnswers)
    }
  }

  const submitQuizHandler = async (finalAnswersMap) => {
    setIsSubmitting(true)
    setSubmitError(null)
    try {
      const finalAnswersArray = Object.entries(finalAnswersMap)
        .map(([qId, aContent]) => ({ question_id: qId, answer_content: aContent }))

      await submitQuiz({ quiz_id: quizId, answers: finalAnswersArray })
      clearDraft(quizId)

      navigate(`/student/class/${classId}/quiz/${quizId}/results`)
    } catch (err) {
      setSubmitError(err.message || 'Failed to submit quiz.')
      setIsSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper">
        <Spinner color="ink" />
      </div>
    )
  }

  if (isSubmitting) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center text-center p-6 bg-paper"
        aria-live="assertive"
      >
        <h2 className="font-display text-2xl font-semibold mb-6 text-ink">
          Submitting your answers...
        </h2>
        <Spinner color="ink" />
        <p className="mt-6 text-sm text-slate">
          Saving your responses...
        </p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col bg-paper">
        <DashboardNav />
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-10 flex flex-col items-start gap-4">
          <BackLink to={`/student/class/${classId}`}>Back to class</BackLink>
          <ErrorBanner className="w-full">{error}</ErrorBanner>
          <Button onClick={fetchQuiz} variant="secondary">Try again</Button>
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

  const currentQuestion = questions[currentIndex]
  const isFirst = currentIndex === 0
  const isLast = currentIndex === questions.length - 1
  const progressPercent = ((currentIndex + 1) / questions.length) * 100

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
                onClick={() => {
                  setCurrentAnswer(opt)
                  setValidationError('')
                }}
                className={`w-full text-left p-4 rounded-xl border-2 transition-all font-medium text-base outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-ink cursor-pointer ${
                  isSelected
                    ? 'bg-ink border-ink text-white'
                    : 'bg-white border-border text-charcoal shadow-[0_2px_4px_rgba(0,0,0,0.02)] hover:border-border-input'
                }`}
              >
                {opt}
              </button>
            )
          })}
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
            onChange={(e) => {
              setCurrentAnswer(e.target.value.slice(0, maxChars))
              setValidationError('')
            }}
            placeholder="Type your answer here..."
            className="w-full p-4 bg-white border border-border text-charcoal rounded-lg focus:outline-none focus:ring-2 focus:ring-ink"
          />
        )}

        {showCounter && (
          <div className="text-right text-xs text-slate">
            {charCount} / {maxChars}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-10 flex flex-col">
        <div className="mb-8" aria-live="polite">
          <div className="flex items-center justify-between mb-2">
            {quiz?.title && (
              <span className="font-display text-base font-semibold text-ink">
                {quiz.title}
              </span>
            )}
            <span className="text-sm font-medium text-slate">
              Question {currentIndex + 1} of {questions.length}
            </span>
          </div>
          <div
            className="w-full h-1.5 rounded-full overflow-hidden bg-slate/20"
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div
              className="h-full bg-amber transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <div className="bg-white p-6 md:p-10 rounded-2xl border border-border shadow-sm flex-1 flex flex-col">
          <div className="flex items-center gap-3 mb-6">
            <TypeBadge type={currentQuestion.type} />
            <DifficultyBadge level={currentQuestion.difficulty} />
          </div>

          <h1 className="font-display text-2xl md:text-3xl font-semibold mb-10 leading-snug text-ink">
            {currentQuestion.content}
          </h1>

          <div className="flex-1">
            {renderInput()}
            {validationError && (
              <p className="mt-2 text-sm font-medium text-brick">
                {validationError}
              </p>
            )}
            {submitError && (
              <div className="mt-4">
                <ErrorBanner>{submitError}</ErrorBanner>
              </div>
            )}
          </div>

          <div className="mt-12 flex items-center justify-between pt-6 border-t border-border-subtle">
            {!isFirst ? (
              <Button onClick={handlePrevious} variant="secondary">
                Previous
              </Button>
            ) : (
              <span />
            )}

            <Button
              onClick={handleNext}
              variant={isLast ? 'primary' : 'secondary'}
            >
              {isLast ? 'Submit quiz' : 'Next question'}
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
