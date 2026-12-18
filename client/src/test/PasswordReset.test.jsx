import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockResetPasswordForEmail,
  mockGetSession,
  mockOnAuthStateChange,
  mockUpdateUser,
  mockSignOut,
  mockLogout,
  mockUseAuth,
} = vi.hoisted(() => ({
  mockResetPasswordForEmail: vi.fn(),
  mockGetSession: vi.fn(),
  mockOnAuthStateChange: vi.fn(),
  mockUpdateUser: vi.fn(),
  mockSignOut: vi.fn(),
  mockLogout: vi.fn(),
  mockUseAuth: vi.fn(),
}))

vi.mock('../lib/supabaseClient.js', () => ({
  default: {
    auth: {
      resetPasswordForEmail: mockResetPasswordForEmail,
      getSession: mockGetSession,
      onAuthStateChange: mockOnAuthStateChange,
      updateUser: mockUpdateUser,
      signOut: mockSignOut,
    },
  },
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: mockUseAuth,
}))

import ForgotPasswordPage from '../pages/ForgotPasswordPage.jsx'
import ResetPasswordPage from '../pages/ResetPasswordPage.jsx'
import LoginPage from '../pages/LoginPage.jsx'

describe('Password reset flow (/forgot-password, /reset-password, /login)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.replaceState({}, '', '/')
    mockLogout.mockResolvedValue(undefined)
    mockUseAuth.mockReturnValue({
      user: null,
      profile: null,
      loading: false,
      isRecoverySession: false,
      logout: mockLogout,
      reloadProfile: vi.fn(),
    })
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    })
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('ForgotPasswordPage', () => {
    it('shows neutral message on success AND on non-rate-limit errors, with a 30s countdown disabling the button', async () => {
      vi.useFakeTimers()
      mockResetPasswordForEmail.mockResolvedValueOnce({
        error: { status: 400, message: 'User not found' },
      })

      render(
        <MemoryRouter initialEntries={['/forgot-password']}>
          <ForgotPasswordPage />
        </MemoryRouter>
      )

      const emailInput = screen.getByLabelText(/Email/i)
      fireEvent.change(emailInput, { target: { value: 'unknown@school.edu' } })
      fireEvent.submit(emailInput.closest('form'))

      await act(async () => {
        await Promise.resolve()
      })

      expect(mockResetPasswordForEmail).toHaveBeenCalledWith('unknown@school.edu', {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      expect(
        screen.getByText("If that email exists, we've sent a reset link.")
      ).toBeInTheDocument()

      const submitBtn = screen.getByRole('button', { name: /Send reset link \(30s\)/i })
      expect(submitBtn).toBeDisabled()

      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(screen.getByRole('button', { name: /Send reset link \(29s\)/i })).toBeDisabled()

      act(() => {
        vi.advanceTimersByTime(29000)
      })
      expect(screen.getByRole('button', { name: /^Send reset link$/i })).not.toBeDisabled()
    })

    it('shows exact rate-limit error on 429 without starting cooldown', async () => {
      const user = userEvent.setup()
      mockResetPasswordForEmail.mockResolvedValueOnce({
        error: { status: 429, code: 'over_email_send_rate_limit', message: 'Rate limit exceeded' },
      })

      render(
        <MemoryRouter initialEntries={['/forgot-password']}>
          <ForgotPasswordPage />
        </MemoryRouter>
      )

      await user.type(screen.getByLabelText(/Email/i), 'teacher@school.edu')
      await user.click(screen.getByRole('button', { name: /Send reset link/i }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Too many requests. Please try again in a few minutes.'
      )
      expect(screen.queryByText(/If that email exists/i)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^Send reset link$/i })).not.toBeDisabled()
    })
  })

  describe('ResetPasswordPage', () => {
    it('shows expired-link state with link to /forgot-password when opened directly without a recovery session', async () => {
      render(
        <MemoryRouter initialEntries={['/reset-password']}>
          <ResetPasswordPage />
        </MemoryRouter>
      )

      expect(
        await screen.findByText(/This password reset link is invalid or has expired/i)
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Request a new reset link/i })).toHaveAttribute(
        'href',
        '/forgot-password'
      )
    })

    it('shows expired-link state when URL carries Supabase otp_expired error', async () => {
      window.history.replaceState({}, '', '/reset-password#error=access_denied&error_code=otp_expired')

      render(
        <MemoryRouter initialEntries={['/reset-password']}>
          <ResetPasswordPage />
        </MemoryRouter>
      )

      expect(
        await screen.findByText(/This password reset link is invalid or has expired/i)
      ).toBeInTheDocument()
    })

    it('validates shared password rules, updates password, logs out, and redirects to /login with one-time success message', async () => {
      const user = userEvent.setup()
      mockUseAuth.mockReturnValue({
        user: { id: 'u-rec' },
        profile: null,
        loading: false,
        isRecoverySession: true,
        logout: mockLogout,
        reloadProfile: vi.fn(),
      })
      mockGetSession.mockResolvedValue({
        data: { session: { user: { id: 'u-rec' } } },
        error: null,
      })
      mockUpdateUser.mockResolvedValueOnce({ data: { user: { id: 'u-rec' } }, error: null })

      render(
        <MemoryRouter initialEntries={['/reset-password']}>
          <Routes>
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      )

      const newPwInput = await screen.findByLabelText(/^New password/i)
      const confirmInput = screen.getByLabelText(/^Confirm new password/i)

      // Weak password rejected by shared rules
      await user.type(newPwInput, 'weak')
      await user.type(confirmInput, 'weak')
      await user.click(screen.getByRole('button', { name: /Update password/i }))
      expect(
        await screen.findByText('Password must be at least 8 characters.')
      ).toBeInTheDocument()
      expect(mockUpdateUser).not.toHaveBeenCalled()

      // Valid strong password succeeds -> updateUser -> logout -> /login with success message
      await user.clear(newPwInput)
      await user.clear(confirmInput)
      await user.type(newPwInput, 'GapMap2026!')
      await user.type(confirmInput, 'GapMap2026!')
      await user.click(screen.getByRole('button', { name: /Update password/i }))

      await waitFor(() => {
        expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'GapMap2026!' })
      })
      expect(mockLogout).toHaveBeenCalledTimes(1)
      expect(
        await screen.findByText('Your password has been updated. Log in with your new password.')
      ).toBeInTheDocument()
    })
  })
})
