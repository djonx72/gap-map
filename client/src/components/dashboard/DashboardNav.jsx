/**
 * DashboardNav — top navigation bar for Teacher and Student dashboards.
 *
 * Props (all optional — falls back to AuthContext + /login redirect):
 *  - userName?: string
 *  - role?: 'teacher' | 'student'
 *  - onLogout?: () => void
 *
 * Layout: GapMap wordmark (left) | user name + role badge + logout (right)
 */
import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import GapMapLogo from '../common/GapMapLogo.jsx'
import { useAuth } from '../../hooks/useAuth.js'

const ROLE_BADGE_CLASSES = {
  teacher: { label: 'Teacher', className: 'bg-sage-light text-sage-dark' },
  student: { label: 'Student', className: 'bg-student-bg text-student-text' },
}

export default function DashboardNav({ userName, role, onLogout }) {
  const navigate = useNavigate()
  const auth = useAuth()

  const resolvedName = userName ?? auth?.profile?.full_name ?? ''
  const resolvedRole = role ?? auth?.profile?.role ?? ''
  const roleBadge = ROLE_BADGE_CLASSES[resolvedRole] ?? {
    label: resolvedRole,
    className: 'bg-control-bg text-slate',
  }

  async function handleLogout() {
    if (onLogout) {
      await onLogout()
      return
    }
    await auth?.logout?.()
    navigate('/login', { replace: true })
  }

  return (
    <header className="w-full px-6 py-4 flex items-center justify-between border-b bg-surface border-border">
      <GapMapLogo size="md" />

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-medium text-charcoal">
            {resolvedName}
          </span>
          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-full ${roleBadge.className}`}
          >
            {roleBadge.label}
          </span>
        </div>

        <span className="hidden sm:block w-px h-5 bg-border-input" />

        <button
          type="button"
          id="btn-logout"
          onClick={handleLogout}
          className="flex items-center gap-1.5 text-sm font-medium text-slate hover:text-charcoal transition-colors duration-150 cursor-pointer px-1"
          aria-label="Log out"
        >
          <LogOut size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Log out</span>
        </button>
      </div>
    </header>
  )
}
