import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import PasswordStrengthMeter from '../components/auth/PasswordStrengthMeter.jsx'
import SignaturePanel from '../components/auth/SignaturePanel.jsx'
import FormField from '../components/auth/FormField.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import { ToastProvider } from '../components/feedback/index.js'

const { mockSignIn, mockSignUp } = vi.hoisted(() => ({
  mockSignIn: vi.fn(),
  mockSignUp: vi.fn(),
}))

vi.mock('../lib/supabaseClient.js', () => ({
  default: {
    auth: {
      signInWithPassword: mockSignIn,
      signUp: mockSignUp,
      signOut: vi.fn(),
    },
  },
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    loading: false,
    isRecoverySession: false,
    reloadProfile: vi.fn(),
  }),
}))

import LoginPage from '../pages/LoginPage.jsx'
import SignupPage from '../pages/SignupPage.jsx'

function mockReducedMotion(matches) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

describe('Auth polish: PasswordStrengthMeter, SignaturePanel, FormField, AuthButton', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    vi.clearAllMocks()
    mockReducedMotion(false)
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    vi.useRealTimers()
  })

  it('PasswordStrengthMeter transitions through Empty, Weak, Fair, Strong and throttles aria-live announcements', () => {
    vi.useFakeTimers()
    const { rerender } = render(<PasswordStrengthMeter password="" />)
    expect(screen.getByText('0/5')).toBeInTheDocument()

    // Weak (2 of 5: lowercase + number)
    rerender(<PasswordStrengthMeter password="a1" />)
    expect(screen.getByText('Weak')).toBeInTheDocument()

    // Fair (4 of 5: length, upper, lower, number — missing special)
    rerender(<PasswordStrengthMeter password="GapMap2026" />)
    expect(screen.getByText('Fair')).toBeInTheDocument()

    // Strong (all 5 shared rules met)
    rerender(<PasswordStrengthMeter password="GapMap2026!" />)
    expect(screen.getByText('Strong')).toBeInTheDocument()

    // Throttled aria-live polite region updates after delay
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(
      screen.getByText('Password strength: Strong (5 of 5 requirements met).')
    ).toBeInTheDocument()
  })

  it('SignaturePanel respects reduced-motion by pausing glow and omitting travelling dot animation', () => {
    mockReducedMotion(true)
    const { container } = render(<SignaturePanel />)
    const glow = container.querySelector('.gm-sig-breathe')
    expect(glow).toHaveAttribute('data-paused', 'true')
    expect(container.querySelector('animateMotion')).toBeNull()
  })

  it('FormField links inline error with aria-describedby and announces via role="alert"', () => {
    render(
      <FormField
        id="test-email"
        label="Email"
        value=""
        onChange={() => {}}
        error="Please enter your email address."
      />
    )
    const input = screen.getByLabelText('Email')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'test-email-error')
    const alert = screen.getByRole('alert')
    expect(alert).toHaveAttribute('id', 'test-email-error')
    expect(alert).toHaveTextContent('Please enter your email address.')
  })

  it('AuthButton locks its measured width while loading to prevent layout shift', () => {
    const { rerender } = render(<AuthButton loading={false}>Log in</AuthButton>)
    const btn = screen.getByRole('button', { name: 'Log in' })
    btn.getBoundingClientRect = () => ({ width: 280, height: 44, top: 0, left: 0, right: 280, bottom: 44 })

    // Re-measure on idle, then switch to loading
    rerender(<AuthButton loading={false}>Log in</AuthButton>)
    rerender(<AuthButton loading>Logging in…</AuthButton>)

    expect(screen.getByRole('button', { name: 'Logging in…' }).style.minWidth).toBe('280px')
  })

  it('LoginPage skips shake under reduced motion and displays post-reset confirmation toast', async () => {
    mockReducedMotion(true)
    mockSignIn.mockResolvedValueOnce({ data: null, error: { message: 'Invalid' } })

    render(
      <ToastProvider>
        <MemoryRouter
          initialEntries={[
            {
              pathname: '/login',
              state: { message: 'Your password has been updated. Log in with your new password.' },
            },
          ]}
        >
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    // Toast + status banner rendered
    expect(
      screen.getAllByText('Your password has been updated. Log in with your new password.').length
    ).toBeGreaterThanOrEqual(1)

    // Trigger failed submit -> alert announced, no shake class under reduced motion
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Please enter your email and password.'
    )
    const form = screen.getByRole('button', { name: 'Log in' }).closest('form')
    expect(form).not.toHaveClass('gm-form-shake')
  })

  it('SignupPage cross-fades school-code helper text when RoleToggle changes', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/signup']}>
          <SignupPage />
        </MemoryRouter>
      </ToastProvider>
    )

    expect(
      screen.getByText("Ask your school administrator for your school's teacher code.")
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: "I'm a student" }))
    expect(
      screen.getByText('Ask your teacher or school administrator for your school code.')
    ).toBeInTheDocument()
  })
})
