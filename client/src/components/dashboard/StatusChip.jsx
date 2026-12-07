/**
 * StatusChip — small status pill for quizzes using only GapMap palette tints.
 *
 * Props:
 *  - status: 'draft' | 'published' | 'closed'
 */
const STATUS_STYLES = {
  draft: {
    label: 'Draft',
    className: 'bg-transparent text-charcoal border border-slate',
  },
  published: {
    label: 'Published',
    className: 'bg-sage-light text-sage-dark border border-sage-border',
  },
  closed: {
    label: 'Closed',
    className: 'bg-slate text-paper border border-slate',
  },
}

export default function StatusChip({ status }) {
  const config = STATUS_STYLES[status] || STATUS_STYLES.draft

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${config.className}`}
    >
      {config.label}
    </span>
  )
}
