/**
 * LandingPage — public entry page at "/".
 *
 * Redirects already-authenticated users to their role's dashboard after AuthContext
 * finishes loading (with no flash of the landing page), and redirects active password
 * recovery sessions to /reset-password.
 */
import { Link, Navigate } from 'react-router-dom'
import GapMapLogo from '../components/common/GapMapLogo.jsx'
import Spinner from '../components/common/Spinner.jsx'
import { HEATMAP_LEVEL_STYLES } from '../components/insights/heatmapStyles.js'
import { useAuth } from '../hooks/useAuth.js'
import { getDashboardPathForRole } from '../utils/validation.js'

const MOCK_CONCEPTS = [
  'Place value',
  'Equiv. fractions',
  'Adding fractions',
  'Linear equations',
  'Ratios',
]

// 6 students x 5 concepts; column 1 ("Equiv. fractions") clusters the class-wide gap
const MOCK_ROWS = [
  { name: 'Ama B.',    scores: [92, 33, 45, 85, 78] },
  { name: 'Esi M.',    scores: [88, 25, 50, 80, 82] },
  { name: 'Kofi O.',   scores: [84, 42, 60, 75, 88] },
  { name: 'Kwame A.',  scores: [95, 50, 58, 90, 85] },
  { name: 'Nana Y.',   scores: [80, 38, 40, 72, 68] },
  { name: 'Yaw D.',    scores: [90, 45, 65, 82, 91] },
]

function getCellStyle(pct) {
  if (pct >= 80) return HEATMAP_LEVEL_STYLES.strong
  if (pct >= 50) return HEATMAP_LEVEL_STYLES.weak
  return HEATMAP_LEVEL_STYLES.critical
}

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
    <div className="min-h-screen flex flex-col bg-paper text-charcoal">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-ink focus:text-paper focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>

      {/* 1. Slim top bar */}
      <header className="w-full border-b border-border bg-surface">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="outline-none focus-visible:outline-2 focus-visible:outline-amber focus-visible:outline-offset-4 rounded"
          >
            <GapMapLogo size="md" />
          </Link>

          <nav aria-label="Account" className="flex items-center gap-5">
            <Link
              to="/login"
              className="text-sm font-medium text-ink hover:text-amber transition-colors duration-150"
            >
              Log in
            </Link>
            <Link
              to="/signup"
              className="inline-flex items-center justify-center px-4 py-2 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover transition-colors duration-150"
            >
              Sign up
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* 2. Hero + Signature gap-line + Real HTML/CSS Heatmap Mock */}
        <section
          aria-labelledby="hero-heading"
          className="max-w-6xl mx-auto px-6 py-14 md:py-20"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5 flex flex-col gap-6">
              <h1
                id="hero-heading"
                className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-semibold tracking-tight leading-[1.14] text-ink"
              >
                See exactly what each student is missing, and what to teach next.
              </h1>

              <p className="text-base leading-relaxed text-charcoal">
                GapMap turns short classroom quizzes into a concept-level picture of every
                student&apos;s gaps, so teachers know where to focus tomorrow&apos;s lesson.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/signup"
                  className="inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover transition-colors duration-150"
                >
                  Sign up
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-transparent text-ink border border-ink hover:bg-ink hover:text-white transition-colors duration-150"
                >
                  Log in
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-border bg-surface overflow-hidden shadow-[0_2px_8px_rgba(22,41,59,0.05)]">
                {/* Signature gap-line header band (amber on ink navy) */}
                <div className="bg-ink px-5 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold tracking-wide uppercase text-paper/80">
                      JHS 2A Mathematics
                    </p>
                    <p className="text-xs text-slate mt-0.5">
                      Class concept heatmap &middot; Gap clustered in Equivalent fractions
                    </p>
                  </div>

                  {/* Signature gap line: baseline -> dip into gap -> recovery */}
                  <svg
                    viewBox="0 0 120 32"
                    width="96"
                    height="26"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d="M4 14 H36 C46 14 48 27 60 27 C72 27 74 9 86 9 H116"
                      stroke="#E2963C"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="60" cy="27" r="3" fill="#E2963C" />
                  </svg>
                </div>

                {/* Accessible text summary for screen readers */}
                <p className="sr-only">
                  Sample class heatmap showing six students across five Mathematics concepts:
                  Place value, Equivalent fractions, Adding fractions, Linear equations, and Ratios.
                  Most students are strong in Place value and Ratios (68% to 95%), while all six
                  students struggle in Equivalent fractions (25% to 50%), highlighting it as the
                  primary gap to reteach.
                </p>

                {/* Real HTML/CSS 6x5 heatmap mock */}
                <div className="p-4 sm:p-5 overflow-x-auto" aria-hidden="true">
                  <table className="w-full border-separate border-spacing-1.5 text-xs">
                    <thead>
                      <tr>
                        <th className="text-left font-medium text-slate pb-1.5 pr-2 whitespace-nowrap">
                          Student
                        </th>
                        {MOCK_CONCEPTS.map((concept, colIdx) => (
                          <th
                            key={concept}
                            className={`text-center font-medium pb-1.5 px-1 whitespace-nowrap ${
                              colIdx === 1 ? 'text-ink font-semibold' : 'text-slate'
                            }`}
                          >
                            {concept}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {MOCK_ROWS.map((row) => (
                        <tr key={row.name}>
                          <td className="font-medium text-ink pr-2 py-1 whitespace-nowrap">
                            {row.name}
                          </td>
                          {row.scores.map((pct, colIdx) => {
                            const style = getCellStyle(pct)
                            return (
                              <td key={`${row.name}-${colIdx}`} className="p-0">
                                <div
                                  className="rounded-md border text-center py-2 px-1.5 font-semibold tabular-nums"
                                  style={{
                                    backgroundColor: style.backgroundColor,
                                    color: style.color,
                                    borderColor: style.borderColor,
                                  }}
                                >
                                  {pct}%
                                </div>
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. How it works: Assess -> Diagnose -> Act */}
        <section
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

        {/* 4. For teachers & For students */}
        <section
          aria-labelledby="roles-heading"
          className="border-t border-border bg-paper"
        >
          <div className="max-w-6xl mx-auto px-6 py-16 md:py-20">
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

        {/* 5. Honest line + closing CTA band */}
        <section
          aria-labelledby="closing-heading"
          className="bg-ink text-paper"
        >
          <div className="max-w-6xl mx-auto px-6 py-14 md:py-16 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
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
                className="inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover transition-colors duration-150"
              >
                Sign up
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-transparent text-paper border border-paper/40 hover:border-paper transition-colors duration-150"
              >
                Log in
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* 6. Footer */}
      <footer className="border-t border-border bg-surface">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-wrap items-center justify-between gap-4">
          <GapMapLogo size="sm" />
          <div className="flex items-center gap-6 text-sm">
            <Link
              to="/login"
              className="font-medium text-charcoal hover:text-ink underline-offset-4 hover:underline"
            >
              Log in
            </Link>
            <Link
              to="/signup"
              className="font-medium text-charcoal hover:text-ink underline-offset-4 hover:underline"
            >
              Sign up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
