import { describe, it, expect } from 'vitest'
import { validatePassword } from '../lib/passwordRules.js'

describe('passwordRules.validatePassword', () => {
  it('rejects empty or too-short passwords (< 8 chars)', () => {
    expect(validatePassword('')).toBe('Password must be at least 8 characters.')
    expect(validatePassword('Ab1!xyz')).toBe('Password must be at least 8 characters.')
  })

  it('requires uppercase, lowercase, number, and special character', () => {
    expect(validatePassword('lowercase1!')).toBe(
      'Password must include at least one uppercase letter.'
    )
    expect(validatePassword('UPPERCASE1!')).toBe(
      'Password must include at least one lowercase letter.'
    )
    expect(validatePassword('NoNumbers!')).toBe(
      'Password must include at least one number.'
    )
    expect(validatePassword('NoSpecial1')).toBe(
      'Password must include at least one special character.'
    )
  })

  it('accepts a valid password meeting all rules', () => {
    expect(validatePassword('GapMap2026!')).toBe('')
  })
})
