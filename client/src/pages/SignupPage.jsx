/**
 * SignupPage — split-screen auth layout for teacher & student registration.
 */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import RoleToggle from '../components/auth/RoleToggle.jsx'
import FormField from '../components/auth/FormField.jsx'
import PasswordStrengthMeter from '../components/auth/PasswordStrengthMeter.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import { useToast } from '../components/feedback/index.js'
import supabase from '../lib/supabaseClient.js'
import { createProfile } from '../services/authApi.js'
import { useAuth } from '../hooks/useAuth.js'
import { useReducedMotion } from '../hooks/useReducedMotion.js'
import { validatePassword } from '../lib/passwordRules.js'
import { getDashboardPathForRole } from '../utils/validation.js'

const SCHOOL_CODE_HELPERS = {
  teacher: "Ask your school administrator for your school's teacher code.",
  student: 'Ask your teacher or school administrator for your school code.',
}

export default function SignupPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const reduced = useReducedMotion()
  const { reloadProfile } = useAuth()

  const [fullName, setFullName]         = useState('')
  const [email, setEmail]               = useState('')
  const [password, setPassword]         = useState('')
  const [role, setRole]                 = useState('teacher')
  const [schoolCode, setSchoolCode]     = useState('')
  const [showPw, setShowPw]             = useState(false)
  const [loading, setLoading]           = useState(false)
  const [buttonStatus, setButtonStatus] = useState('idle')
  const [shaking, setShaking]           = useState(false)
  const [success, setSuccess]           = useState(false)
  const [errors, setErrors]             = useState({})
  const [formError, setFormError]       = useState('')

  function triggerShake() {
    if (reduced) return
    setShaking(false)
    requestAnimationFrame(() => setShaking(true))
  }

  function validate() {
    const errs = {}
    if (!fullName.trim()) errs.fullName = 'Please enter your full name.'
    if (!email.trim()) errs.email = 'Please enter your email address.'

    const pwErr = validatePassword(password)
    if (pwErr) errs.password = pwErr

    if (!schoolCode.trim()) errs.schoolCode = 'Please enter your school code.'
    return errs
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setButtonStatus('idle')
    const errs = validate()
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      triggerShake()
      return
    }
    setErrors({})
    setFormError('')
    setLoading(true)

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
    })

    if (signUpError) {
      setFormError(signUpError.message)
      setLoading(false)
      triggerShake()
      return
    }

    const accessToken = signUpData.session?.access_token
    const userId = signUpData.user?.id

    if (!accessToken || !userId) {
      const checkEmailMsg =
        'Please check your inbox and confirm your email address. ' +
        'Once confirmed, log in to complete your account setup.'
      setFormError(checkEmailMsg)
      toast.info('Check your email', { description: checkEmailMsg })
      setLoading(false)
      return
    }

    try {
      await createProfile({
        accessToken,
        id: userId,
        full_name: fullName,
        role,
        school_code: schoolCode,
      })
    } catch (profileError) {
      setFormError(profileError.message)
      setLoading(false)
      triggerShake()
      return
    }

    await reloadProfile(userId)

    setLoading(false)
    setSuccess(true)
    setButtonStatus('success')
    toast.success('Account created')
    if (!reduced) {
      await new Promise(r => setTimeout(r, 400))
    }
    navigate(getDashboardPathForRole(role), { replace: true })
  }

  return (
    <AuthLayout
      title="Start closing the gaps"
      subtitle="Create your GapMap account as a teacher or a student."
      ariaLabel="Create a GapMap account"
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            className="link-slide font-medium text-amber hover:text-amber-hover transition-colors duration-150"
          >
            Log in
          </Link>
        </>
      }
    >
      {formError && <ErrorBanner className="mb-5">{formError}</ErrorBanner>}

      {success && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 px-4 py-3 rounded-lg text-sm font-medium bg-sage-light text-sage-dark border border-sage-border"
        >
          Account created — taking you to your dashboard…
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        onAnimationEnd={() => setShaking(false)}
        className={`flex flex-col gap-5 ${shaking ? 'gm-form-shake' : ''}`.trim()}
      >
        <FormField
          id="signup-name"
          label="Full name"
          type="text"
          value={fullName}
          onChange={e => setFullName(e.target.value)}
          placeholder="Your full name"
          autoComplete="name"
          required
          error={errors.fullName}
        />

        <FormField
          id="signup-email"
          label="Email"
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
          error={errors.email}
        />

        <div className="flex flex-col gap-2">
          <FormField
            id="signup-password"
            label="Password"
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            required
            error={errors.password}
          >
            <button
              type="button"
              id="btn-signup-toggle-password"
              onClick={() => setShowPw(v => !v)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              className="press p-1 rounded cursor-pointer text-slate hover:text-charcoal transition-colors duration-150"
            >
              {showPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </FormField>

          <PasswordStrengthMeter password={password} />
        </div>

        <RoleToggle value={role} onChange={setRole} />

        <FormField
          id="signup-schoolcode"
          label="School code"
          type="text"
          value={schoolCode}
          onChange={e => setSchoolCode(e.target.value)}
          placeholder="e.g. WEST-1A"
          autoComplete="off"
          required
          helperText={SCHOOL_CODE_HELPERS[role]}
          helperKey={role}
          error={errors.schoolCode}
        />

        <div className="pt-1">
          <AuthButton loading={loading} status={buttonStatus}>
            {loading ? 'Creating your account…' : 'Create account'}
          </AuthButton>
        </div>
      </form>
    </AuthLayout>
  )
}
