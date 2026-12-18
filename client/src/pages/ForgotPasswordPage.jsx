/**
 * ForgotPasswordPage — split-screen auth layout for requesting a password reset email.
 *
 * Security & UX posture:
 *  - Always displays the neutral message "If that email exists, we've sent a reset link."
 *    even on errors, EXCEPT rate-limit errors (429 / over_email_send_rate_limit), which
 *    show "Too many requests. Please try again in a few minutes."
 *  - Disables the submit button for 30 seconds after sending with a visible countdown.
 */
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import FormField from '../components/auth/FormField.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import { useToast } from '../components/feedback/index.js'
import { useReducedMotion } from '../hooks/useReducedMotion.js'
import supabase from '../lib/supabaseClient.js'

const COOLDOWN_SECONDS = 30
const NEUTRAL_SUCCESS_MESSAGE = "If that email exists, we've sent a reset link."
const RATE_LIMIT_MESSAGE = 'Too many requests. Please try again in a few minutes.'

function isRateLimitError(err) {
  if (!err) return false
  if (err.status === 429) return true
  if (err.code === 'over_email_send_rate_limit') return true
  return /rate.?limit|too many requests/i.test(String(err.message || ''))
}

export default function ForgotPasswordPage() {
  const { toast } = useToast()
  const reduced = useReducedMotion()
  const [email, setEmail]               = useState('')
  const [loading, setLoading]           = useState(false)
  const [buttonStatus, setButtonStatus] = useState('idle')
  const [shaking, setShaking]           = useState(false)
  const [error, setError]               = useState('')
  const [notice, setNotice]             = useState('')
  const [cooldown, setCooldown]         = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  function triggerShake() {
    if (reduced) return
    setShaking(false)
    requestAnimationFrame(() => setShaking(true))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (loading || cooldown > 0) return

    setError('')
    setNotice('')
    setButtonStatus('idle')

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      triggerShake()
      return
    }

    setLoading(true)

    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        {
          redirectTo: `${window.location.origin}/reset-password`,
        }
      )

      if (isRateLimitError(resetError)) {
        setError(RATE_LIMIT_MESSAGE)
        triggerShake()
        return
      }

      // Never reveal whether an email exists or disclose non-rate-limit auth errors
      setNotice(NEUTRAL_SUCCESS_MESSAGE)
      setButtonStatus('success')
      toast.info('Check your email', { description: NEUTRAL_SUCCESS_MESSAGE })
      setCooldown(COOLDOWN_SECONDS)
    } catch (err) {
      if (isRateLimitError(err)) {
        setError(RATE_LIMIT_MESSAGE)
        triggerShake()
        return
      }
      setNotice(NEUTRAL_SUCCESS_MESSAGE)
      setButtonStatus('success')
      toast.info('Check your email', { description: NEUTRAL_SUCCESS_MESSAGE })
      setCooldown(COOLDOWN_SECONDS)
    } finally {
      setLoading(false)
    }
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
            className="link-slide font-medium text-amber hover:text-amber-hover transition-colors duration-150"
          >
            Back to log in
          </Link>
        </>
      }
    >
      {error && <ErrorBanner className="mb-5">{error}</ErrorBanner>}

      {notice && !error && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 px-4 py-3 rounded-lg text-sm font-medium bg-sage-light text-sage-dark border border-sage-border"
        >
          {notice}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        onAnimationEnd={() => setShaking(false)}
        className={`flex flex-col gap-5 ${shaking ? 'gm-form-shake' : ''}`.trim()}
      >
        <FormField
          id="forgot-email"
          label="Email"
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
          disabled={loading}
        />

        <div className="pt-1">
          <AuthButton loading={loading} status={buttonStatus} disabled={cooldown > 0}>
            {loading
              ? 'Sending reset link…'
              : cooldown > 0
                ? `Send reset link (${cooldown}s)`
                : 'Send reset link'}
          </AuthButton>
        </div>
      </form>
    </AuthLayout>
  )
}
