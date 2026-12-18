/**
 * ResetPasswordPage — public route (/reset-password) for setting a new password
 * after clicking the Supabase password-recovery email link (implicit hash flow).
 */
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import FormField from '../components/auth/FormField.jsx'
import PasswordStrengthMeter from '../components/auth/PasswordStrengthMeter.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import Spinner from '../components/common/Spinner.jsx'
import supabase from '../lib/supabaseClient.js'
import { useAuth } from '../hooks/useAuth.js'
import { useReducedMotion } from '../hooks/useReducedMotion.js'
import { validatePassword, PASSWORD_HELPER_TEXT } from '../lib/passwordRules.js'

const EXPIRED_LINK_MESSAGE =
  'This password reset link is invalid or has expired. Please request a new one.'

function isExpiredOrInvalidLinkError(err) {
  if (!err) return false
  const code = String(err.code || '').toLowerCase()
  const name = String(err.name || '')
  const msg = String(err.message || '')
  if (
    code === 'otp_expired' ||
    code === 'session_not_found' ||
    code === 'bad_jwt' ||
    code === 'invalid_grant' ||
    name === 'AuthSessionMissingError'
  ) {
    return true
  }
  return /expired|invalid.*link|session missing|auth session missing/i.test(msg)
}

function hasRecoveryTypeInHash() {
  try {
    const hashParams = new URLSearchParams((window.location?.hash || '').replace(/^#/, ''))
    return hashParams.get('type') === 'recovery'
  } catch {
    return false
  }
}

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const { isRecoverySession, logout } = useAuth()

  const [checkingSession, setCheckingSession] = useState(true)
  const [hasValidSession, setHasValidSession] = useState(false)
  const [linkError, setLinkError]             = useState('')

  const [password, setPassword]               = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw]                   = useState(false)
  const [showConfirmPw, setShowConfirmPw]     = useState(false)
  const [loading, setLoading]                 = useState(false)
  const [buttonStatus, setButtonStatus]       = useState('idle')
  const [shaking, setShaking]                 = useState(false)
  const [errors, setErrors]                   = useState({})
  const [formError, setFormError]             = useState('')

  function triggerShake() {
    if (reduced) return
    setShaking(false)
    requestAnimationFrame(() => setShaking(true))
  }

  useEffect(() => {
    let active = true

    const searchParams = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const urlError =
      searchParams.get('error_code') ||
      hashParams.get('error_code') ||
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error')

    if (urlError) {
      setLinkError(EXPIRED_LINK_MESSAGE)
      setHasValidSession(false)
      setCheckingSession(false)
      return undefined
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY' && session) {
        setHasValidSession(true)
        setCheckingSession(false)
      }
    })

    supabase.auth
      .getSession()
      .then(({ data: { session }, error: sessionErr }) => {
        if (!active) return
        if (sessionErr) {
          setLinkError(EXPIRED_LINK_MESSAGE)
          setHasValidSession(false)
        } else if (session && (isRecoverySession || hasRecoveryTypeInHash())) {
          setHasValidSession(true)
        } else {
          setHasValidSession(false)
        }
        setCheckingSession(false)
      })
      .catch(() => {
        if (!active) return
        setLinkError('Could not verify your reset link due to a network error. Please try again.')
        setHasValidSession(false)
        setCheckingSession(false)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [isRecoverySession])

  async function handleSubmit(e) {
    e.preventDefault()
    setFormError('')
    setButtonStatus('idle')

    const errs = {}
    const pwErr = validatePassword(password)
    if (pwErr) errs.password = pwErr
    if (password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.'
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      triggerShake()
      return
    }

    setErrors({})
    setLoading(true)

    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })

      if (updateError) {
        if (isExpiredOrInvalidLinkError(updateError)) {
          setLinkError(EXPIRED_LINK_MESSAGE)
          setHasValidSession(false)
          setLoading(false)
          return
        }
        setFormError(updateError.message || 'Could not update your password. Please try again.')
        setLoading(false)
        triggerShake()
        return
      }

      await logout()

      setLoading(false)
      setButtonStatus('success')
      if (!reduced) {
        await new Promise((r) => setTimeout(r, 350))
      }

      navigate('/login', {
        replace: true,
        state: {
          message: 'Your password has been updated. Log in with your new password.',
        },
      })
    } catch {
      setFormError('Network error while updating your password. Please check your connection and try again.')
      setLoading(false)
      triggerShake()
    }
  }

  return (
    <AuthLayout
      title="Set new password"
      subtitle="Choose a strong password for your GapMap account."
      ariaLabel="Set a new GapMap password"
      footer={
        <Link
          to="/login"
          className="link-slide font-medium text-amber hover:text-amber-hover transition-colors duration-150"
        >
          Back to log in
        </Link>
      }
    >
      {checkingSession ? (
        <div className="flex items-center gap-3 py-6 text-sm text-slate">
          <Spinner color="amber" size={18} />
          Verifying your reset link…
        </div>
      ) : !hasValidSession ? (
        <div className="flex flex-col gap-5">
          <ErrorBanner>{linkError || EXPIRED_LINK_MESSAGE}</ErrorBanner>
          <Link
            to="/forgot-password"
            data-surface="amber"
            className="press w-full flex items-center justify-center px-5 py-3 rounded-lg text-sm font-semibold bg-amber hover:bg-amber-hover text-white transition-colors duration-150"
          >
            Request a new reset link
          </Link>
        </div>
      ) : (
        <>
          {formError && <ErrorBanner className="mb-5">{formError}</ErrorBanner>}

          <form
            onSubmit={handleSubmit}
            noValidate
            onAnimationEnd={() => setShaking(false)}
            className={`flex flex-col gap-5 ${shaking ? 'gm-form-shake' : ''}`.trim()}
          >
            <div className="flex flex-col gap-2">
              <FormField
                id="reset-password"
                label="New password"
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                helperText={PASSWORD_HELPER_TEXT}
                required
                disabled={loading}
                error={errors.password}
              >
                <button
                  type="button"
                  id="btn-reset-toggle-password"
                  onClick={() => setShowPw(v => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="press p-1 rounded cursor-pointer text-slate hover:text-charcoal transition-colors duration-150"
                >
                  {showPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </FormField>

              <PasswordStrengthMeter password={password} />
            </div>

            <FormField
              id="reset-confirm-password"
              label="Confirm new password"
              type={showConfirmPw ? 'text' : 'password'}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              autoComplete="new-password"
              required
              disabled={loading}
              error={errors.confirmPassword}
            >
              <button
                type="button"
                id="btn-reset-toggle-confirm-password"
                onClick={() => setShowConfirmPw(v => !v)}
                aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                className="press p-1 rounded cursor-pointer text-slate hover:text-charcoal transition-colors duration-150"
              >
                {showConfirmPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </FormField>

            <div className="pt-1">
              <AuthButton loading={loading} status={buttonStatus}>
                {loading ? 'Updating password…' : 'Update password'}
              </AuthButton>
            </div>
          </form>
        </>
      )}
    </AuthLayout>
  )
}
