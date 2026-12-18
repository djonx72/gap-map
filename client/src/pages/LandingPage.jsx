/**
 * LandingPage — public entry page at "/".
 *
 * Code-split via React.lazy in App.jsx so app routes never download landing assets.
 * Redirects already-authenticated users to their role's dashboard after AuthContext
 * finishes loading (with no flash of the landing page), and redirects active password
 * recovery sessions to /reset-password.
 */
import { useRef } from 'react'
import { Link, Navigate } from 'react-router-dom'
import Spinner from '../components/common/Spinner.jsx'
import LandingNav from '../components/landing/LandingNav.jsx'
import LandingHero from '../components/landing/LandingHero.jsx'
import LandingFooter from '../components/landing/LandingFooter.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { getDashboardPathForRole } from '../utils/validation.js'
import '../styles/landing.css'

const STEPS = [
  {
    num: '01',
    title: 'Assess',
    body: 'Teachers create questions in their class bank and publish short quizzes. Students answer multiple-choice, short-answer, or worked-step questions online.',
  },
  {
    num: '02',
    title: 'Diagnose',
    body: 'GapMap traces wrong answers back to the underlying concept rather than stopping at a mark. Objective answers grade immediately while open responses are analysed in the background.',
  },
  {
    num: '03',
    title: 'Act',
    body: 'Teachers see a class mastery heatmap and a short, ranked summary of what to teach next. Students review plain-language explanations without seeing private teacher notes.',
  },
]

const TEACHER_LINES = [
  'Build a reusable question bank and publish quizzes to your class in minutes.',
  'Spot class-wide concept gaps and students needing attention on a single screen.',
  'Generate a concise next-lesson summary with check-in names and a warm-up question.',
]

const STUDENT_LINES = [
  'Join a class with a six-character code and complete quizzes on any device.',
  'Receive plain-language explanations and a clear next step after submitting.',
  'Never see the teacher\u2019s private diagnostic notes or another student\u2019s results.',
]

export default function LandingPage() {
  const { user, profile, loading, isRecoverySession } = useAuth()
  const topSentinelRef = useRef(null)

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-paper"
        role="status"
        aria-label="Loading…"
      >
        <Spinner color="amber" size={28} />
      </div>
    )
  }

  if (isRecoverySession) {
    return <Navigate to="/reset-password" replace />
  }

  if (user && profile?.role) {
    const dest = getDashboardPathForRole(profile.role)
    if (dest !== '/login') {
      return <Navigate to={dest} replace />
    }
  }

  return (
    <div className="gm-landing relative min-h-screen flex flex-col bg-paper text-charcoal">
      {/* 1.5-viewport sentinel for footer back-to-top button */}
      <div
        ref={topSentinelRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 h-[150vh] w-px"
      />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-ink focus:text-paper focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>

      <LandingNav />

      <main id="main-content" className="flex-1">
        <LandingHero />

        {/* Existing middle sections (preserved with section anchor IDs for nav scroll-spy) */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="border-t border-border bg-surface"
        >
          <div className="max-w-6xl mx-auto px-6 py-16 md:py-20">
            <h2
              id="how-heading"
              className="font-display text-2xl sm:text-3xl font-semibold text-ink mb-10"
            >
              How it works
            </h2>

            <ol className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10 list-none m-0 p-0">
              {STEPS.map((step) => (
                <li key={step.num} className="flex flex-col gap-3">
                  <span className="font-display text-2xl font-medium tabular-nums text-amber leading-none">
                    {step.num}
                  </span>
                  <h3 className="font-display text-xl font-medium text-ink">
                    {step.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-charcoal">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="for-schools"
          aria-labelledby="roles-heading"
          className="border-t border-border bg-paper"
        >
          <div id="root-cause" className="max-w-6xl mx-auto px-6 py-16 md:py-20">
            <h2 id="roles-heading" className="sr-only">
              Designed for teachers and students
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-14">
              <div className="flex flex-col gap-4">
                <h3 className="font-display text-xl font-semibold text-ink">
                  For teachers
                </h3>
                <ul className="flex flex-col gap-3 list-none m-0 p-0">
                  {TEACHER_LINES.map((line) => (
                    <li
                      key={line}
                      className="text-sm leading-relaxed text-charcoal pl-4 border-l-2 border-amber"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-col gap-4">
                <h3 className="font-display text-xl font-semibold text-ink">
                  For students
                </h3>
                <ul className="flex flex-col gap-3 list-none m-0 p-0">
                  {STUDENT_LINES.map((line) => (
                    <li
                      key={line}
                      className="text-sm leading-relaxed text-charcoal pl-4 border-l-2 border-sage"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section
          id="trust"
          aria-labelledby="closing-heading"
          className="bg-ink text-paper"
        >
          <div id="faq" className="max-w-6xl mx-auto px-6 py-14 md:py-16 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="flex flex-col gap-2 max-w-xl">
              <p className="text-sm text-paper/80">
                Diagnoses are AI-assisted; teachers stay in charge.
              </p>
              <h2
                id="closing-heading"
                className="font-display text-2xl sm:text-3xl font-semibold text-paper"
              >
                Start mapping your class&apos;s gaps today.
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/signup"
                data-surface="amber"
                className="press inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover transition-colors duration-150"
              >
                Sign up
              </Link>
              <Link
                to="/login"
                className="press inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-transparent text-paper border border-paper/40 hover:border-paper transition-colors duration-150"
              >
                Log in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter topSentinelRef={topSentinelRef} />
    </div>
  )
}
