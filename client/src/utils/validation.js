/**
 * Shared client-side form validation helpers.
 */

export function validatePassword(password) {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters.'
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.'
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.'
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.'
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character.'
  }
  return ''
}

export function getDashboardPathForRole(role) {
  if (role === 'teacher') return '/teacher-dashboard'
  if (role === 'student') return '/student-dashboard'
  return '/login'
}
