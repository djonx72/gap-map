/**
 * LandingPage — public entry page at "/".
 *
 * Code-split via React.lazy in App.jsx so app routes never download landing assets.
 * Redirects already-authenticated users to their role's dashboard after AuthContext
 * finishes loading (with no flash of the landing page), and redirects active password
 * recovery sessions to /reset-password.
 */
import { useRef } from 'react'
import { Navigate } from 'react-router-dom'
import Spinner from '../components/common/Spinner.jsx'
import LandingNav from '../components/landing/LandingNav.jsx'
import LandingHero from '../components/landing/LandingHero.jsx'
import GapDivider from '../components/landing/GapDivider.jsx'
import ProblemSection from '../components/landing/ProblemSection.jsx'
import HowItWorksSection from '../components/landing/HowItWorksSection.jsx'
import RootCauseSection from '../components/landing/RootCauseSection.jsx'
import AudiencesSection from '../components/landing/AudiencesSection.jsx'
import TrustSection from '../components/landing/TrustSection.jsx'
import FaqSection from '../components/landing/FaqSection.jsx'
import FinalCtaSection from '../components/landing/FinalCtaSection.jsx'
import LandingFooter from '../components/landing/LandingFooter.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { getDashboardPathForRole } from '../utils/validation.js'
import '../styles/landing.css'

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

        <GapDivider />
        <ProblemSection />

        <GapDivider />
        <HowItWorksSection />

        <GapDivider />
        <RootCauseSection />

        <GapDivider />
        <AudiencesSection />

        <GapDivider />
        <TrustSection />

        <GapDivider />
        <FaqSection />

        <FinalCtaSection />
      </main>

      <LandingFooter topSentinelRef={topSentinelRef} />
    </div>
  )
}
