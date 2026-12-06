/**
 * SchoolClassCard — a single class summary card for the student's school class list.
 */
export default function SchoolClassCard({ name, subject, teacherName, isEnrolled, onClick }) {
  const Component = onClick ? 'button' : 'div'

  return (
    <Component
      onClick={onClick}
      className={`group block w-full p-6 bg-surface rounded-xl border border-border shadow-[0_2px_4px_rgba(0,0,0,0.02)] transition-all duration-150 text-left ${
        onClick
          ? 'cursor-pointer hover:border-border-input hover:shadow-[0_4px_8px_rgba(0,0,0,0.05)] outline-none focus-visible:ring-2 focus-visible:ring-amber'
          : 'cursor-default'
      }`}
    >
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-semibold mb-1 text-ink">
            {name}
          </h3>
          <p className="text-sm mb-4 text-slate">
            {subject}
          </p>
          <div className="text-sm font-medium text-charcoal">
            Taught by {teacherName}
          </div>
        </div>
        {isEnrolled ? (
          <div
            className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EDF2EC] text-sage"
            aria-label="You are enrolled in this class"
          >
            Enrolled
          </div>
        ) : (
          <div className="text-xs text-slate">
            Join class to access
          </div>
        )}
      </div>
    </Component>
  )
}
