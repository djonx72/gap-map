import { Link } from 'react-router-dom'
import GapMapLogo from '../components/common/GapMapLogo.jsx'

const TOC_ITEMS = [
  { id: 'data-minimisation', label: '1. Data Minimisation' },
  { id: 'access-control', label: '2. Access Control' },
  { id: 'retention-schedule', label: '3. Retention Schedule' },
  { id: 'deletion-erasure', label: '4. Deletion & Right to Erasure' },
  { id: 'sub-processors', label: '5. Sub-Processors' },
]

/**
 * PrivacyPage — static JSX rendering of the repository's PRIVACY.md verbatim,
 * in GapMap's typographic style with a sticky table of contents.
 */
export default function PrivacyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-charcoal">
      <a
        href="#privacy-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-ink focus:text-paper focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>

      <header className="w-full border-b border-border bg-surface">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="rounded">
            <GapMapLogo size="md" />
          </Link>
          <Link
            to="/"
            className="link-slide text-sm font-medium text-ink"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main id="privacy-main" className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 md:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Sticky Table of Contents */}
          <aside className="lg:col-span-4 lg:sticky lg:top-8">
            <nav
              aria-label="Privacy policy sections"
              className="rounded-2xl border border-border bg-surface p-5"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate mb-3">
                Contents
              </p>
              <ol className="flex flex-col gap-2 list-none m-0 p-0 text-sm">
                {TOC_ITEMS.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="link-slide text-charcoal hover:text-ink"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          {/* Verbatim PRIVACY.md content */}
          <article className="lg:col-span-8 max-w-[68ch] flex flex-col gap-10">
            <header className="flex flex-col gap-4 border-b border-border pb-8">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
                Privacy Policy
              </p>
              <h1 className="font-display text-[clamp(1.85rem,3.4vw,2.5rem)] font-semibold tracking-[-0.02em] leading-[1.15] text-ink">
                GapMap — Data Retention &amp; Privacy Policy (Phase 1 Prototype)
              </h1>
              <p className="text-base leading-relaxed text-charcoal">
                This document defines how GapMap collects, stores, retains, and deletes student and
                teacher data during the Phase 1 prototype and school pilot phases.
              </p>
            </header>

            <section id="data-minimisation" className="flex flex-col gap-4 scroll-mt-10">
              <h2 className="font-display text-2xl font-semibold text-ink">
                1. Data Minimisation
              </h2>
              <p className="text-sm leading-relaxed text-charcoal">
                GapMap collects only the minimum data needed to deliver diagnostic learning
                feedback:
              </p>
              <ul className="flex flex-col gap-3 pl-5 list-disc text-sm leading-relaxed text-charcoal">
                <li>
                  <strong className="text-ink">Account &amp; Profile:</strong> email address (in
                  Supabase Auth), full display name, role (
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    teacher
                  </code>{' '}
                  or{' '}
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    student
                  </code>
                  ), and school affiliation (
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    school_id
                  </code>
                  ,{' '}
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    school_name
                  </code>
                  ).
                </li>
                <li>
                  <strong className="text-ink">Classroom Data:</strong> class name, subject,
                  teacher-authored questions, student quiz submissions, AI diagnostic analyses, and
                  per-topic mastery profiles.
                </li>
                <li>
                  <strong className="text-ink">No unnecessary PII in AI requests:</strong> When
                  analysing an individual answer or generating a class gap report, GapMap{' '}
                  <strong className="text-ink">never</strong> sends student names, emails, user IDs,
                  or school names to Google Gemini. Class reports send only canonical topic labels,
                  aggregate accuracy/attempt counts, and grouped conceptual root-gap labels.
                </li>
                <li>
                  <strong className="text-ink">Log Redaction:</strong> Server-side request logs
                  redact passwords, tokens, emails, student answers, question content, and AI
                  diagnostic text.
                </li>
              </ul>
            </section>

            <section id="access-control" className="flex flex-col gap-4 scroll-mt-10">
              <h2 className="font-display text-2xl font-semibold text-ink">
                2. Access Control
              </h2>
              <ul className="flex flex-col gap-3 pl-5 list-disc text-sm leading-relaxed text-charcoal">
                <li>All protected API routes require a verified Supabase Bearer JWT.</li>
                <li>
                  Teachers can only access classes they own and students enrolled in those classes.
                </li>
                <li>
                  Students can only access classes they are enrolled in and their own
                  submissions/results;{' '}
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    questions.correct_answer
                  </code>
                  ,{' '}
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    questions.explanation
                  </code>
                  ,{' '}
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    classes.class_code
                  </code>
                  , and{' '}
                  <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                    ai_analyses.teacher_report
                  </code>{' '}
                  are never returned to student endpoints.
                </li>
                <li>
                  Row Level Security (RLS) is enabled across all PostgreSQL tables as
                  defense-in-depth.
                </li>
              </ul>
            </section>

            <section id="retention-schedule" className="flex flex-col gap-4 scroll-mt-10">
              <h2 className="font-display text-2xl font-semibold text-ink">
                3. Retention Schedule
              </h2>
              <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-paper text-xs font-semibold uppercase tracking-[0.06em] text-slate">
                      <th className="px-4 py-3">Data Category</th>
                      <th className="px-4 py-3">Retention Period</th>
                      <th className="px-4 py-3">Rationale</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-charcoal">
                    <tr>
                      <td className="px-4 py-3 font-medium text-ink">
                        Active school / class / question bank
                      </td>
                      <td className="px-4 py-3">Duration of school term or pilot</td>
                      <td className="px-4 py-3">Needed for ongoing teacher insights</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-medium text-ink">
                        Student quiz submissions &amp;{' '}
                        <code className="px-1 py-0.5 rounded bg-control-bg text-xs">
                          ai_analyses
                        </code>
                      </td>
                      <td className="px-4 py-3">
                        End of academic year (max 12 months) or 30 days after pilot concludes
                      </td>
                      <td className="px-4 py-3">
                        Supports teacher remediation without indefinite retention
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-medium text-ink">
                        <code className="px-1 py-0.5 rounded bg-control-bg text-xs">
                          student_profiles
                        </code>{' '}
                        mastery summaries
                      </td>
                      <td className="px-4 py-3">
                        End of academic year (max 12 months) or upon account deletion
                      </td>
                      <td className="px-4 py-3">Tracks topic mastery across quizzes</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-medium text-ink">
                        Synthetic dev/test seed accounts (
                        <code className="px-1 py-0.5 rounded bg-control-bg text-xs">
                          @seed.gapmap.test
                        </code>
                        )
                      </td>
                      <td className="px-4 py-3">
                        Deleted immediately after testing via{' '}
                        <code className="px-1 py-0.5 rounded bg-control-bg text-xs">--cleanup</code>
                      </td>
                      <td className="px-4 py-3">Never retained in staging or production</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-medium text-ink">Server HTTP/error logs</td>
                      <td className="px-4 py-3">
                        Managed by host (Render) rolling retention (≤ 30 days)
                      </td>
                      <td className="px-4 py-3">Security &amp; operational debugging only</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section id="deletion-erasure" className="flex flex-col gap-4 scroll-mt-10">
              <h2 className="font-display text-2xl font-semibold text-ink">
                4. Deletion &amp; Right to Erasure
              </h2>
              <p className="text-sm leading-relaxed text-charcoal">
                All user-owned tables (
                <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                  profiles
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                  class_enrollments
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                  submissions
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                  ai_analyses
                </code>
                ,{' '}
                <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                  student_profiles
                </code>
                ) are configured with{' '}
                <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                  ON DELETE CASCADE
                </code>{' '}
                foreign keys anchored to{' '}
                <code className="px-1.5 py-0.5 rounded bg-control-bg text-xs text-ink">
                  auth.users(id)
                </code>
                .
              </p>
              <ul className="flex flex-col gap-3 pl-5 list-disc text-sm leading-relaxed text-charcoal">
                <li>
                  <strong className="text-ink">Deleting a student or teacher account</strong> in
                  Supabase Auth automatically cascades and permanently removes their profile, class
                  enrolments, quiz submissions, AI analyses, and mastery profile rows.
                </li>
                <li>
                  <strong className="text-ink">Deleting a class</strong> automatically cascades and
                  removes all questions, enrolments, submissions, and AI analyses belonging to that
                  class.
                </li>
                <li>
                  <strong className="text-ink">
                    School / Parent / Student deletion requests:
                  </strong>{' '}
                  Schools or guardians may request deletion of a student&apos;s or class&apos;s
                  records at any time. Requests are fulfilled within{' '}
                  <strong className="text-ink">7 business days</strong> by removing the target
                  user(s) or class in Supabase.
                </li>
              </ul>
            </section>

            <section id="sub-processors" className="flex flex-col gap-4 scroll-mt-10">
              <h2 className="font-display text-2xl font-semibold text-ink">
                5. Sub-Processors
              </h2>
              <ul className="flex flex-col gap-3 pl-5 list-disc text-sm leading-relaxed text-charcoal">
                <li>
                  <strong className="text-ink">Supabase (PostgreSQL &amp; Auth):</strong> Primary
                  encrypted-at-rest data store and authentication provider.
                </li>
                <li>
                  <strong className="text-ink">Google Gemini API:</strong> Stateless diagnostic
                  inference on anonymised question/answer text (no student PII transmitted).
                </li>
                <li>
                  <strong className="text-ink">Vercel / Render:</strong> HTTPS-enforced frontend and
                  backend hosting.
                </li>
              </ul>
            </section>
          </article>
        </div>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="max-w-5xl mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate">
          <p className="tabular-nums">&copy; {new Date().getFullYear()} GapMap</p>
          <div className="flex items-center gap-5">
            <Link to="/" className="link-slide text-charcoal hover:text-ink">
              Home
            </Link>
            <Link to="/login" className="link-slide text-charcoal hover:text-ink">
              Log in
            </Link>
            <Link to="/signup" className="link-slide text-charcoal hover:text-ink">
              Sign up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
