import { Link } from 'react-router-dom'
import GapLine from '../motion/GapLine.jsx'
import HeroHeatmap from './HeroHeatmap.jsx'
import { getRequestAccessHref, REQUEST_ACCESS_FALLBACK } from '../../lib/requestAccess.js'

const LEAD_WORDS = ['See', 'exactly', 'what', 'each', 'student', 'is', 'missing,', 'and']
const HIGHLIGHT_WORDS = ['what', 'to', 'teach', 'next.']

export default function LandingHero() {
  const requestHref = getRequestAccessHref()
  const isExternal = Boolean(requestHref && !requestHref.startsWith('mailto:'))

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden"
    >
      {/* Marketing background textures: hairline grid + 6% dot field */}
      <div className="gm-hero-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      {/* Faint topographic contour-line SVG */}
      <svg
        viewBox="0 0 1200 560"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full text-ink/[0.045]"
      >
        <path
          d="M-60 440 C 180 390, 320 490, 560 430 S 940 310, 1260 360"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M-40 340 C 210 290, 380 380, 620 320 S 980 210, 1240 260"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M-20 220 C 240 180, 420 250, 680 190 S 1020 110, 1240 150"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>

      {/* Large faint GapLine across the bottom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 opacity-20"
      >
        <GapLine
          d="M0 32 H340 C420 32 450 58 540 58 C630 58 660 18 760 18 H1200"
          viewBox="0 0 1200 70"
          strokeWidth={2}
          className="w-full h-14 text-amber"
        />
      </div>

      <div className="relative max-w-6xl mx-auto px-6 pt-10 pb-16 md:pt-16 md:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left column: copy & CTAs */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
              Learning-gap diagnosis for schools
            </p>

            <h1
              id="hero-heading"
              className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-semibold tracking-[-0.02em] leading-[1.12] text-ink max-w-[18ch]"
            >
              {LEAD_WORDS.map((word, idx) => (
                <span key={`${word}-${idx}`}>
                  <span className="gm-hero-word" style={{ '--wi': idx }}>
                    {word}
                  </span>{' '}
                </span>
              ))}
              <span className="relative inline-block">
                {HIGHLIGHT_WORDS.map((word, idx) => (
                  <span key={`${word}-${idx}`}>
                    <span
                      className="gm-hero-word"
                      style={{ '--wi': LEAD_WORDS.length + idx }}
                    >
                      {word}
                    </span>
                    {idx < HIGHLIGHT_WORDS.length - 1 ? ' ' : ''}
                  </span>
                ))}
                <svg
                  viewBox="0 0 220 12"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 -bottom-1 w-full h-2.5 text-amber/75"
                >
                  <path
                    d="M2 8 C 60 3, 155 3, 218 7"
                    pathLength={1}
                    stroke="currentColor"
                    strokeWidth="4"
                    strokeLinecap="round"
                    className="gm-marker-path"
                  />
                </svg>
              </span>
            </h1>

            <p className="text-base leading-relaxed text-charcoal max-w-[52ch]">
              GapMap turns short classroom quizzes into a concept-level picture of every
              student&apos;s gaps, so teachers know where to focus tomorrow&apos;s lesson.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/signup"
                data-surface="amber"
                className="press inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover transition-colors duration-150"
              >
                Sign up
              </Link>
              <Link
                to="/login"
                className="press inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-transparent text-ink border border-ink hover:bg-ink hover:text-white transition-colors duration-150"
              >
                Log in
              </Link>
            </div>

            <p className="text-xs leading-relaxed text-charcoal/80 max-w-[46ch]">
              You&apos;ll need your school&apos;s code to sign up.{' '}
              {requestHref ? (
                <a
                  href={requestHref}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  className="link-slide font-medium text-ink"
                >
                  Request pilot access
                </a>
              ) : (
                <span>{REQUEST_ACCESS_FALLBACK}</span>
              )}
            </p>
          </div>

          {/* Right column: interactive sample heatmap + single <=14% amber radial glow */}
          <div className="lg:col-span-7 relative">
            <div
              aria-hidden="true"
              className="gm-hero-glow pointer-events-none absolute -inset-10 rounded-full"
            />
            <div className="relative">
              <HeroHeatmap />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
