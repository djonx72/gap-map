/**
 * EmptyState — a styled empty-state panel for dashboard list areas.
 */
export default function EmptyState({ icon, heading, body }) {
  return (
    <div className="w-full rounded-2xl flex flex-col items-center justify-center px-8 py-16 text-center border-2 border-dashed border-border-input bg-surface">
      {icon && (
        <div
          className="mb-5 w-14 h-14 rounded-full flex items-center justify-center bg-border-subtle"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}

      <h2 className="font-display text-xl font-medium mb-2 text-ink">
        {heading}
      </h2>
      <p className="text-sm leading-relaxed max-w-xs text-slate">
        {body}
      </p>
    </div>
  )
}
