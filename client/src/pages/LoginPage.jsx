/**
 * LoginPage — split-screen auth layout.
 */
import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import FormField from '../components/auth/FormField.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import { useToast } from '../components/feedback/index.js'
import supabase from '../lib/supabaseClient.js'
import { useAuth } from '../hooks/useAuth.js'
import { useReducedMotion } from '../hooks/useReducedMotion.js'
import { getDashboardPathForRole } from '../utils/validation.js'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { toast } = useToast()
  const reduced = useReducedMotion()
  const { user, profile, loading: authLoading, isRecoverySession, reloadProfile } = useAuth()
  const [statusMessage] = useState(() => location.state?.message || '')
  const toastedStatusRef = useRef(false)

  const [email, setEmail]               = useState('')
  const [password, setPassword]         = useState('')
  const [showPw, setShowPw]             = useState(false)
  const [loading, setLoading]           = useState(false)
  const [buttonStatus, setButtonStatus] = useState('idle')
  const [shaking, setShaking]           = useState(false)
  const [error, setError]               = useState('')

  // Show post-reset login confirmation as a toast once and clear route state
  useEffect(() => {
    if (statusMessage && !toastedStatusRef.current) {
      toastedStatusRef.current = true
      toast.success(statusMessage)
    }
    if (location.state?.message) {
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [statusMessage, location.pathname, location.state, navigate, toast])

  // Redirect already-authenticated users with a valid profile straight to their dashboard
  useEffect(() => {
    if (!authLoading && !isRecoverySession && user && profile?.role) {
      const dest = getDashboardPathForRole(profile.role)
      if (dest !== '/login') {
        navigate(dest, { replace: true })
      }
    }
  }, [authLoading, isRecoverySession, user, profile, navigate])

  function triggerShake() {
    if (reduced) return
    setShaking(false)
    requestAnimationFrame(() => setShaking(true))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setButtonStatus('idle')

    if (!email.trim() || !password) {
      setError('Please enter your email and password.')
      triggerShake()
      return
    }

    setLoading(true)

    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError) {
      setError('Invalid email or password.')
      setLoading(false)
      triggerShake()
      return
    }

    const loadedProfile = await reloadProfile(data.user?.id)
    if (!loadedProfile?.role) {
      await supabase.auth.signOut()
      setError(
        'Your account profile is incomplete. Please contact your school administrator or sign up again.'
      )
      setLoading(false)
      triggerShake()
      return
    }

    setLoading(false)
    setButtonStatus('success')
    if (!reduced) {
      await new Promise((r) => setTimeout(r, 350))
    }
    navigate(getDashboardPathForRole(loadedProfile.role), { replace: true })
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to your GapMap account."
      ariaLabel="Log in to GapMap"
      footer={
        <>
          New to GapMap?{' '}
          <Link
            to="/signup"
            className="link-slide font-medium text-amber hover:text-amber-hover transition-colors duration-150"
          >
            Create an account
          </Link>
        </>
      }
    >
      {statusMessage && !error && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 px-4 py-3 rounded-lg text-sm font-medium bg-sage-light text-sage-dark border border-sage-border"
        >
          {statusMessage}
        </div>
      )}

      {error && <ErrorBanner className="mb-5">{error}</ErrorBanner>}

      <form
        onSubmit={handleSubmit}
        noValidate
        onAnimationEnd={() => setShaking(false)}
        className={`flex flex-col gap-5 ${shaking ? 'gm-form-shake' : ''}`.trim()}
      >
        <FormField
          id="login-email"
          label="Email"
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
        />

        <FormField
          id="login-password"
          label="Password"
          type={showPw ? 'text' : 'password'}
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Your password"
          autoComplete="current-password"
          required
        >
          <button
            type="button"
            id="btn-toggle-password"
            onClick={() => setShowPw(v => !v)}
            aria-label={showPw ? 'Hide password' : 'Show password'}
            className="press p-1 rounded cursor-pointer text-slate hover:text-charcoal transition-colors duration-150"
          >
            {showPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        </FormField>

        <div className="flex justify-end -mt-2">
          <Link
            to="/forgot-password"
            className="link-slide text-xs font-medium text-slate hover:text-amber transition-colors duration-150"
          >
            Forgot password?
          </Link>
        </div>

        <div className="pt-1">
          <AuthButton loading={loading} status={buttonStatus}>
            {loading ? 'Logging in…' : 'Log in'}
          </AuthButton>
        </div>
      </form>
    </AuthLayout>
  )
}
