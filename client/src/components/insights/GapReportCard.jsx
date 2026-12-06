/**
 * GapReportCard — a single ranked gap card in the Class Report.
 */
export default function GapReportCard({ gap, totalStudents }) {
  if (!gap) return null

  const { rank, topic, evidence, summary, suggested_action } = gap
  const accuracyPct =
    evidence?.accuracy !== null && evidence?.accuracy !== undefined
      ? Math.round(evidence.accuracy * 100)
      : null

  const affected = evidence?.students_affected ?? 0
  const denominator = totalStudents && totalStudents >= affected ? totalStudents : null

  const evidenceParts = []
  if (accuracyPct !== null) {
    evidenceParts.push(`${accuracyPct}% correct`)
  }
  if (denominator) {
    evidenceParts.push(`${affected} of ${denominator} students struggling`)
  } else if (affected > 0) {
    evidenceParts.push(`${affected} ${affected === 1 ? 'student' : 'students'} struggling`)
  }

  return (
    <article className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
      <div className="flex items-baseline gap-3.5">
        <span
          className="font-display text-2xl font-medium leading-none shrink-0 tabular-nums text-amber"
          aria-label={`Priority ${rank}`}
        >
          {rank}
        </span>

        <div className="min-w-0">
          <h3 className="font-display text-lg font-medium leading-snug text-ink">
            {topic}
          </h3>
          {evidenceParts.length > 0 && (
            <p className="text-xs font-medium mt-1 text-slate">
              {evidenceParts.join(' · ')}
            </p>
          )}
        </div>
      </div>

      <p className="text-sm leading-relaxed text-charcoal">
        {summary}
      </p>

      {suggested_action && (
        <div className="rounded-r-lg px-4 py-3.5 bg-paper border-l-[3px] border-amber">
          <p className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-slate">
            Suggested action
          </p>
          <p className="text-sm leading-relaxed text-charcoal">
            {suggested_action}
          </p>
        </div>
      )}
    </article>
  )
}
