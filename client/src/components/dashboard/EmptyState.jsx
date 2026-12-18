/**
 * EmptyState — a styled empty-state panel with a drawn GapLine illustration.
 */
import GapLine from '../motion/GapLine.jsx'

export default function EmptyState({ icon, heading, body, action }) {
  return (
    <div className="w-full rounded-2xl flex flex-col items-center justify-center px-8 py-14 text-center border border-dashed border-border-input bg-surface">
      <div className="mb-4 flex flex-col items-center gap-2" aria-hidden="true">
        {icon && (
          <div className="w-11 h-11 rounded-full flex items-center justify-center bg-border-subtle">
            {icon}
          </div>
        )}
        <GapLine variant="empty" className="w-28 h-6 text-amber/80" strokeWidth={1.75} />
      </div>

      <h2 className="font-display text-xl font-medium mb-2 text-ink">
        {heading}
      </h2>
      <p className="text-sm leading-relaxed max-w-sm text-slate">
        {body}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
