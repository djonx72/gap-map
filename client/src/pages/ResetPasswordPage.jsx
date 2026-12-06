/**
 * ResetPasswordPage — split-screen auth layout for setting a new password
 * after clicking the Supabase password-recovery email link.
 */
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import SignaturePanel from '../components/auth/SignaturePanel.jsx'
import FormField from '../components/auth/FormField.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import GapMapLogo from '../components/common/GapMapLogo.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import Spinner from '../components/common/Spinner.jsx'
import supabase from '../lib/supabaseClient.js'

function validatePassword(password) {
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

export default function ResetPasswordPage() {
  const navigate = useNavigate()

  const [checkingSession, setCheckingSession] = useState(true)
  const [hasValidSession, setHasValidSession] = useState(false)
  const [linkError, setLinkError]             = useState('')

  const [password, setPassword]               = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw]                   = useState(false)
  const [showConfirmPw, setShowConfirmPw]     = useState(false)
  const [loading, setLoading]                 = useState(false)
  const [errors, setErrors]                   = useState({})
  const [formError, setFormError]             = useState('')

  useEffect(() => {
    let active = true

    // Surface any error returned by Supabase in the URL query or hash (e.g. expired link)
    const searchParams = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const urlError =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error')

    if (urlError) {
      setLinkError('This password reset link is invalid or has expired. Please request a new one.')
      setCheckingSession(false)
      return
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setHasValidSession(true)
        setCheckingSession(false)
      }
    })

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return
      if (session) {
        setHasValidSession(true)
      }
      setCheckingSession(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    setFormError('')

    const errs = {}
    const pwErr = validatePassword(password)
    if (pwErr) errs.password = pwErr
    if (password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.'
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      return
    }

    setErrors({})
    setLoading(true)

    const { error: updateError } = await supabase.auth.updateUser({ password })

    if (updateError) {
      setFormError(updateError.message || 'Could not update your password. Please try again.')
      setLoading(false)
      return
    }

    // Sign out the temporary recovery session so the user logs in cleanly with their new password.
    await supabase.auth.signOut()

    navigate('/login', {
      replace: true,
      state: {
        message: 'Your password has been updated. Log in with your new password.',
      },
    })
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
          aria-label="Set a new GapMap password"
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
                Set new password
              </h1>
              <p className="text-sm" style={{ color: '#8A94A6' }}>
                Choose a strong password for your GapMap account.
              </p>
            </div>

            {checkingSession ? (
              <div className="flex items-center gap-3 py-6 text-sm" style={{ color: '#8A94A6' }}>
                <Spinner color="amber" size={18} />
                Verifying your reset link…
              </div>
            ) : !hasValidSession ? (
              <div className="flex flex-col gap-5">
                <ErrorBanner>
                  {linkError || 'This password reset link is invalid or has expired. Please request a new one.'}
                </ErrorBanner>
                <Link
                  to="/forgot-password"
                  className="w-full flex items-center justify-center px-5 py-3 rounded-lg text-sm font-semibold transition-all duration-150"
                  style={{ backgroundColor: '#E2963C', color: '#FFFFFF' }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#c97d2c' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#E2963C' }}
                >
                  Request a new reset link
                </Link>
              </div>
            ) : (
              <>
                {formError && (
                  <ErrorBanner className="mb-5">
                    {formError}
                  </ErrorBanner>
                )}

                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
                  <FormField
                    id="reset-password"
                    label="New password"
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    helperText="Must include uppercase, lowercase, a number, and a special character."
                    required
                    error={errors.password}
                  >
                    <button
                      type="button"
                      id="btn-reset-toggle-password"
                      onClick={() => setShowPw(v => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="cursor-pointer"
                      style={{ color: '#8A94A6' }}
                      onMouseEnter={e => { e.currentTarget.style.color = '#26313D' }}
                      onMouseLeave={e => { e.currentTarget.style.color = '#8A94A6' }}
                    >
                      {showPw
                        ? <EyeOff size={16} aria-hidden="true" />
                        : <Eye size={16} aria-hidden="true" />
                      }
                    </button>
                  </FormField>

                  <FormField
                    id="reset-confirm-password"
                    label="Confirm new password"
                    type={showConfirmPw ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    autoComplete="new-password"
                    required
                    error={errors.confirmPassword}
                  >
                    <button
                      type="button"
                      id="btn-reset-toggle-confirm-password"
                      onClick={() => setShowConfirmPw(v => !v)}
                      aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                      className="cursor-pointer"
                      style={{ color: '#8A94A6' }}
                      onMouseEnter={e => { e.currentTarget.style.color = '#26313D' }}
                      onMouseLeave={e => { e.currentTarget.style.color = '#8A94A6' }}
                    >
                      {showConfirmPw
                        ? <EyeOff size={16} aria-hidden="true" />
                        : <Eye size={16} aria-hidden="true" />
                      }
                    </button>
                  </FormField>

                  <div className="pt-1">
                    <AuthButton loading={loading}>
                      {loading ? 'Updating password…' : 'Update password'}
                    </AuthButton>
                  </div>
                </form>
              </>
            )}

            <p className="mt-6 text-sm text-center" style={{ color: '#8A94A6' }}>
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
