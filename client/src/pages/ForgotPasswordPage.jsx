/**
 * ForgotPasswordPage — split-screen auth layout for requesting a password reset email.
 *
 * Uses Supabase Auth's resetPasswordForEmail() and redirects back to /reset-password.
 * Never reveals whether an email address is registered.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import SignaturePanel from '../components/auth/SignaturePanel.jsx'
import FormField from '../components/auth/FormField.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import GapMapLogo from '../components/common/GapMapLogo.jsx'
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
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F6F5F1' }}>

      {/* ── Mobile top band ──────────────────────────────────────────────────── */}
      <div
        className="md:hidden flex items-center justify-center py-6 px-6"
        style={{ backgroundColor: '#16293B', minHeight: '80px' }}
      >
        <GapMapLogo size="lg" inverted />
      </div>

      {/* ── Main split layout ────────────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col md:flex-row">

        {/* ── Form panel ───────────────────────────────────────────────────── */}
        <main
          className="flex flex-1 flex-col justify-center px-8 py-14 md:px-16 lg:px-24"
          aria-label="Reset your GapMap password"
        >
          <div className="w-full max-w-sm mx-auto">
            <div className="hidden md:block mb-10">
              <GapMapLogo size="md" />
            </div>

            <div className="mb-8">
              <h1
                className="font-display text-4xl font-semibold leading-tight mb-2"
                style={{ color: '#16293B' }}
              >
                Reset password
              </h1>
              <p className="text-sm" style={{ color: '#8A94A6' }}>
                Enter your email address and we'll send you a link to set a new password.
              </p>
            </div>

            {error && (
              <ErrorBanner className="mb-5">
                {error}
              </ErrorBanner>
            )}

            {sent ? (
              <div
                role="status"
                aria-live="polite"
                className="mb-6 px-4 py-4 rounded-lg text-sm leading-relaxed"
                style={{
                  backgroundColor: '#EAF3EA',
                  color: '#3A6E37',
                  border: '1px solid #b8d9b6',
                }}
              >
                <p className="font-semibold mb-1">Check your inbox</p>
                <p>
                  If an account exists for <span className="font-medium">{email.trim()}</span>,
                  we've sent a password reset link. Check your spam folder if you don't see it within a minute.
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

            <p className="mt-6 text-sm text-center" style={{ color: '#8A94A6' }}>
              Remembered your password?{' '}
              <Link
                to="/login"
                className="font-medium transition-colors duration-150"
                style={{ color: '#E2963C' }}
                onMouseEnter={e => { e.currentTarget.style.color = '#c97d2c' }}
                onMouseLeave={e => { e.currentTarget.style.color = '#E2963C' }}
              >
                Back to log in
              </Link>
            </p>
          </div>
        </main>

        {/* ── Signature panel — desktop only ───────────────────────────────── */}
        <aside
          className="hidden md:flex md:w-5/12 lg:w-[45%]"
          aria-hidden="true"
          style={{ backgroundColor: '#16293B', minHeight: '100%' }}
        >
          <SignaturePanel />
        </aside>
      </div>
    </div>
  )
}
