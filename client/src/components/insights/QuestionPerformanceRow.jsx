import MathText from '../math/MathText.jsx'
/**
 * QuestionPerformanceRow — question-level summary row on TopicInsightsPage.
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
    <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border-subtle last:border-b-0">
      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge type={question.type} />
          <DifficultyBadge level={question.difficulty} />
        </div>
        <p className="text-sm font-medium truncate text-ink">
          <MathText>{question.question_text}</MathText>
        </p>
      </div>

      <span className="text-xs font-medium tabular-nums whitespace-nowrap shrink-0 text-slate">
        {statsText}
      </span>
    </div>
  )
}
