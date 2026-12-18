/**
 * DashboardNav — sticky top navigation bar for Teacher and Student dashboards.
 * Gains a subtle shadow after scrolling past an IntersectionObserver sentinel.
 */
import { useEffect, useRef, useState } from 'react'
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
  const sentinelRef = useRef(null)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || typeof IntersectionObserver === 'undefined') return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setScrolled(!entry.isIntersecting)
        }
      },
      { threshold: 0 }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [])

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
    <>
      <div
        ref={sentinelRef}
        aria-hidden="true"
        data-testid="dashboard-nav-sentinel"
        className="pointer-events-none h-px w-full"
      />
      <header
        data-scrolled={scrolled ? 'true' : 'false'}
        className="sticky top-0 z-30 w-full px-6 py-4 flex items-center justify-between border-b bg-surface/95 backdrop-blur-sm border-border transition-shadow duration-200"
        style={{ boxShadow: scrolled ? 'var(--shadow-sm)' : 'none' }}
      >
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
            className="press flex items-center gap-1.5 text-sm font-medium text-slate hover:text-charcoal transition-colors duration-150 cursor-pointer px-1"
            aria-label="Log out"
          >
            <LogOut size={15} aria-hidden="true" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </header>
    </>
  )
}
