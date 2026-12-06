/**
 * ProtectedRoute.jsx — route guard for authenticated and role-gated pages.
 *
 * Props:
 *  - children:     JSX to render if access is allowed.
 *  - allowedRole:  Optional. 'teacher' | 'student'. If omitted, any authenticated
 *                  user is allowed.
 *
 * Behaviour:
 *  - While loading: render a centered spinner (no redirect yet).
 *  - Not authenticated: redirect to /login.
 *  - Authenticated with a different valid role: redirect to that role's dashboard.
 *  - Authenticated without a profile row: redirect to /login.
 *  - Authenticated and role matches (or no role required): render children.
 */
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.js'
import Spinner from '../common/Spinner.jsx'
import { getDashboardPathForRole } from '../../utils/validation.js'

export default function ProtectedRoute({ children, allowedRole }) {
  const { user, profile, loading } = useAuth()

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-paper"
        aria-label="Loading…"
        role="status"
      >
        <Spinner color="amber" size={28} />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (allowedRole && profile?.role !== allowedRole) {
    const redirectPath = getDashboardPathForRole(profile?.role)
    return <Navigate to={redirectPath} replace />
  }

  return children
}
