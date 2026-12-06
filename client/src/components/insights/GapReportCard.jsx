/**
 * GapReportCard — a single ranked gap card in the Class Report.
 *
 * Props:
 *  - gap: {
 *      rank: number,
 *      topic: string,
 *      evidence: { accuracy: number, attempts: number, students_affected: number },
 *      summary: string,
 *      suggested_action: string | null
 *    }
 *  - totalStudents: number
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
    <article
      className="rounded-2xl border p-6 flex flex-col gap-4"
      style={{
        backgroundColor: '#FDFCF9',
        borderColor: '#E2DED8',
      }}
    >
      <div className="flex items-baseline gap-3.5">
        <span
          className="font-display text-2xl font-medium leading-none shrink-0 tabular-nums"
          style={{ color: '#E2963C' }}
          aria-label={`Priority ${rank}`}
        >
          {rank}
        </span>

        <div className="min-w-0">
          <h3
            className="font-display text-lg font-medium leading-snug"
            style={{ color: '#16293B' }}
          >
            {topic}
          </h3>
          {evidenceParts.length > 0 && (
            <p className="text-xs font-medium mt-1" style={{ color: '#8A94A6' }}>
              {evidenceParts.join(' · ')}
            </p>
          )}
        </div>
      </div>

      <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
        {summary}
      </p>

      {suggested_action && (
        <div
          className="rounded-r-lg px-4 py-3.5"
          style={{
            backgroundColor: '#F6F5F1',
            borderLeft: '3px solid #E2963C',
          }}
        >
          <p
            className="text-xs font-semibold uppercase tracking-wider mb-1.5"
            style={{ color: '#8A94A6' }}
          >
            Suggested action
          </p>
          <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
            {suggested_action}
          </p>
        </div>
      )}
    </article>
  )
}
