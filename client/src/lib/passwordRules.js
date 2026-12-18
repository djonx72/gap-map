/**
 * passwordRules.js — single source of truth for GapMap client password validation.
 *
 * Extracted unchanged from the original SignupPage validation so SignupPage and
 * ResetPasswordPage enforce identical rules:
 *  - Minimum 8 characters
 *  - At least one uppercase letter (A-Z)
 *  - At least one lowercase letter (a-z)
 *  - At least one number (0-9)
 *  - At least one special character (non-alphanumeric)
 */

export const PASSWORD_MIN_LENGTH = 8

export const PASSWORD_HELPER_TEXT =
  'At least 8 characters, including uppercase, lowercase, a number, and a special character.'

/**
 * Shared rule list matching validatePassword() 1-to-1 (used by PasswordStrengthMeter).
 */
export const PASSWORD_RULES = [
  { id: 'length', label: '8+ characters', test: (pw) => Boolean(pw && pw.length >= PASSWORD_MIN_LENGTH) },
  { id: 'upper', label: 'Uppercase letter', test: (pw) => /[A-Z]/.test(pw || '') },
  { id: 'lower', label: 'Lowercase letter', test: (pw) => /[a-z]/.test(pw || '') },
  { id: 'number', label: 'Number', test: (pw) => /[0-9]/.test(pw || '') },
  { id: 'special', label: 'Special character', test: (pw) => /[^A-Za-z0-9]/.test(pw || '') },
]

/**
 * Validates a candidate password against GapMap's password rules.
 * Returns an empty string when valid, or a user-facing error message when invalid.
 *
 * @param {string} password
 * @returns {string}
 */
export function validatePassword(password) {
  if (!password || password.length < PASSWORD_MIN_LENGTH) {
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
