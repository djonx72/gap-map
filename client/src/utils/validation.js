/**
 * Shared client-side form validation helpers.
 * Password rules live in `client/src/lib/passwordRules.js` and are re-exported here
 * for backwards compatibility.
 */
export { validatePassword, PASSWORD_MIN_LENGTH, PASSWORD_HELPER_TEXT } from '../lib/passwordRules.js'

export function getDashboardPathForRole(role) {
  if (role === 'teacher') return '/teacher-dashboard'
  if (role === 'student') return '/student-dashboard'
  return '/login'
}
