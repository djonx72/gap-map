/**
 * LoginPage — split-screen auth layout.
 */
import { useState, useEffect } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import FormField from '../components/auth/FormField.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import supabase from '../lib/supabaseClient.js'
import { useAuth } from '../hooks/useAuth.js'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { profile } = useAuth()
  const statusMessage = location.state?.message || ''

  const [email, setEmail]               = useState('')
  const [password, setPassword]         = useState('')
  const [showPw, setShowPw]             = useState(false)
  const [loading, setLoading]           = useState(false)
  const [error, setError]               = useState('')
  const [loginSuccess, setLoginSuccess] = useState(false)

  useEffect(() => {
    if (loginSuccess && profile) {
      navigate(
        profile.role === 'teacher' ? '/teacher-dashboard' : '/student-dashboard',
        { replace: true }
      )
    }
  }, [loginSuccess, profile, navigate])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    if (!email.trim() || !password) {
      setError('Please enter your email and password.')
      return
    }

    setLoading(true)

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError) {
      setError('Invalid email or password.')
      setLoading(false)
      return
    }

    setLoginSuccess(true)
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
            className="font-medium text-amber hover:text-amber-hover transition-colors duration-150"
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
          className="mb-5 px-4 py-3 rounded-lg text-sm font-medium bg-[#EAF3EA] text-[#3A6E37] border border-[#b8d9b6]"
        >
          {statusMessage}
        </div>
      )}

      {error && <ErrorBanner className="mb-5">{error}</ErrorBanner>}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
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
            className="cursor-pointer text-slate hover:text-charcoal transition-colors duration-150"
          >
            {showPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        </FormField>

        <div className="flex justify-end -mt-2">
          <Link
            to="/forgot-password"
            className="text-xs font-medium text-slate hover:text-amber transition-colors duration-150"
          >
            Forgot password?
          </Link>
        </div>

        <div className="pt-1">
          <AuthButton loading={loading}>
            {loading ? 'Logging in…' : 'Log in'}
          </AuthButton>
        </div>
      </form>
    </AuthLayout>
  )
}
