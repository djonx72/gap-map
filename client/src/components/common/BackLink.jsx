/**
 * BackLink — consistent back navigation link used across dashboard and insights pages.
 */
import { Link } from 'react-router-dom'

export default function BackLink({ to, children, className = '' }) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center gap-1.5 text-sm font-medium text-slate hover:text-ink transition-colors duration-150 ${className}`}
    >
      <span aria-hidden="true">←</span>
      {children}
    </Link>
  )
}
