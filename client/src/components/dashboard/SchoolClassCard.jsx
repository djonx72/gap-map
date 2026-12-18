/**
 * SchoolClassCard — a single class summary card for the student's school class list.
 * Uses Spotlight + .lift on hover-capable devices and scales in the "Enrolled" badge.
 */
import Spotlight from '../motion/Spotlight.jsx'

export default function SchoolClassCard({ name, subject, teacherName, isEnrolled, onClick }) {
  const Component = onClick ? 'button' : 'div'

  return (
    <Spotlight
      as={Component}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group ${onClick ? 'lift press cursor-pointer hover:border-border-input' : 'cursor-default'} block w-full p-6 bg-surface rounded-xl border border-border transition-[border-color,transform,box-shadow] duration-150 text-left`}
      style={{ boxShadow: 'var(--shadow-sm)' }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold mb-1 text-ink truncate">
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
            className="gm-badge-pop shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-sage-light text-sage-dark border border-sage-border"
            aria-label="You are enrolled in this class"
          >
            Enrolled
          </div>
        ) : (
          <div className="shrink-0 text-xs text-slate">
            Join class to access
          </div>
        )}
      </div>
    </Spotlight>
  )
}
