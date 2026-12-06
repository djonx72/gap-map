/**
 * QuestionPerformanceRow — question-level summary row on TopicInsightsPage.
 *
 * Props:
 *  - question: { id, question_text, type, difficulty, attempts, correct, accuracy }
 */
import TypeBadge from '../dashboard/TypeBadge.jsx'
import DifficultyBadge from '../dashboard/DifficultyBadge.jsx'

export default function QuestionPerformanceRow({ question }) {
  if (!question) return null

  const hasAttempts = (question.attempts ?? 0) > 0
  const statsText = hasAttempts && question.accuracy !== null && question.accuracy !== undefined
    ? `${Math.round(question.accuracy * 100)}% correct · ${question.attempts} ${question.attempts === 1 ? 'attempt' : 'attempts'}`
    : 'No attempts yet'

  return (
    <div
      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b last:border-b-0"
      style={{ borderColor: '#EFECE6' }}
    >
      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge type={question.type} />
          <DifficultyBadge level={question.difficulty} />
        </div>
        <p className="text-sm font-medium truncate" style={{ color: '#16293B' }}>
          {question.question_text}
        </p>
      </div>

      <span
        className="text-xs font-medium tabular-nums whitespace-nowrap shrink-0"
        style={{ color: '#8A94A6' }}
      >
        {statsText}
      </span>
    </div>
  )
}
