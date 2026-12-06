/**
 * ForgotPasswordPage — split-screen auth layout for requesting a password reset email.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import FormField from '../components/auth/FormField.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import supabase from '../lib/supabaseClient.js'

export default function ForgotPasswordPage() {
  const [email, setEmail]     = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')
  const [sent, setSent]       = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    setLoading(true)

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      trimmedEmail,
      {
        redirectTo: `${window.location.origin}/reset-password`,
      }
    )

    setLoading(false)

    if (resetError) {
      if (resetError.status === 429) {
        setError('Too many reset attempts. Please wait a few minutes before trying again.')
      } else {
        setError('Unable to send a reset email right now. Please try again.')
      }
      return
    }

    setSent(true)
  }

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Enter your email address and we'll send you a link to set a new password."
      ariaLabel="Reset your GapMap password"
      footer={
        <>
          Remembered your password?{' '}
          <Link
            to="/login"
            className="font-medium text-amber hover:text-amber-hover transition-colors duration-150"
          >
            Back to log in
          </Link>
        </>
      }
    >
      {error && <ErrorBanner className="mb-5">{error}</ErrorBanner>}

      {sent ? (
        <div
          role="status"
          aria-live="polite"
          className="mb-6 px-4 py-4 rounded-lg text-sm leading-relaxed bg-sage-light text-sage-dark border border-sage-border"
        >
          <p className="font-semibold mb-1">Check your inbox</p>
          <p>
            If an account exists for <span className="font-medium">{email.trim()}</span>,
            we&apos;ve sent a password reset link. Check your spam folder if you don&apos;t see it within a minute.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          <FormField
            id="forgot-email"
            label="Email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />

          <div className="pt-1">
            <AuthButton loading={loading}>
              {loading ? 'Sending reset link…' : 'Send reset link'}
            </AuthButton>
          </div>
        </form>
      )}
    </AuthLayout>
  )
}
