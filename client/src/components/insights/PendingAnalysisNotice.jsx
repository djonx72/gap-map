/**
 * PendingAnalysisNotice — slim, calm muted notice shown only when
 * answers are still awaiting analysis.
 */
export default function PendingAnalysisNotice({ count = 0 }) {
  if (!count || count <= 0) return null

  return (
    <div
      role="status"
      className="px-4 py-2.5 rounded-lg border border-border bg-surface text-sm text-slate"
    >
      {count} {count === 1 ? 'answer is' : 'answers are'} still awaiting analysis and{' '}
      {count === 1 ? "isn't" : "aren't"} counted yet.
    </div>
  )
}
