/**
 * PendingAnalysisNotice — slim, calm muted notice shown only when
 * answers are still awaiting analysis.
 *
 * Props:
 *  - count: number (pending_analysis_count)
 */
export default function PendingAnalysisNotice({ count = 0 }) {
  if (!count || count <= 0) return null

  return (
    <div
      role="status"
      className="px-4 py-2.5 rounded-lg border text-sm"
      style={{
        backgroundColor: '#FDFCF9',
        borderColor: '#E2DED8',
        color: '#26313D',
      }}
    >
      <span style={{ color: '#8A94A6' }}>
        {count} {count === 1 ? 'answer is' : 'answers are'} still awaiting analysis and{' '}
        {count === 1 ? "isn't" : "aren't"} counted yet.
      </span>
    </div>
  )
}
