import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import GapMapLogo from '../common/GapMapLogo.jsx'
import { getRequestAccessHref, REQUEST_ACCESS_FALLBACK } from '../../lib/requestAccess.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const PRODUCT_LINKS = [
  { id: 'how-it-works', label: 'How it works' },
  { id: 'root-cause', label: 'Root cause' },
  { id: 'audiences', label: 'For schools' },
  { id: 'faq', label: 'FAQ' },
]

export default function LandingFooter({ topSentinelRef }) {
  const reduced = useReducedMotion()
  const [showBackToTop, setShowBackToTop] = useState(false)
  const requestHref = getRequestAccessHref()
  const isExternal = Boolean(requestHref && !requestHref.startsWith('mailto:'))
  const year = new Date().getFullYear()

  useEffect(() => {
    const sentinel = topSentinelRef?.current
    if (!sentinel || typeof IntersectionObserver === 'undefined') return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // Sentinel sits at the top 1.5 viewports; once scrolled past it, show Back to top
          setShowBackToTop(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0)
        }
      },
      { threshold: 0 }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [topSentinelRef])

  const handleBackToTop = () => {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }

  return (
    <footer className="relative overflow-hidden border-t border-border bg-surface text-charcoal">
      <div className="relative z-10 max-w-6xl mx-auto px-6 pt-14 pb-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 pb-12">
          {/* Column 1: Brand */}
          <div className="flex flex-col gap-3">
            <GapMapLogo size="sm" />
            <p className="font-display text-base font-medium text-ink">
              Find the gap. Close it.
            </p>
            <p className="text-xs leading-relaxed text-charcoal/80 max-w-[28ch]">
              AI-assisted diagnoses. Teachers stay in charge.
            </p>
          </div>

          {/* Column 2: Product */}
          <div className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
              Product
            </h2>
            <ul className="flex flex-col gap-2.5 list-none m-0 p-0 text-sm">
              {PRODUCT_LINKS.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="link-slide text-charcoal hover:text-ink"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Get started */}
          <div className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
              Get started
            </h2>
            <ul className="flex flex-col gap-2.5 list-none m-0 p-0 text-sm">
              <li>
                <Link to="/signup" className="link-slide text-charcoal hover:text-ink">
                  Sign up
                </Link>
              </li>
              <li>
                <Link to="/login" className="link-slide text-charcoal hover:text-ink">
                  Log in
                </Link>
              </li>
              <li>
                <Link to="/forgot-password" className="link-slide text-charcoal hover:text-ink">
                  Forgot password
                </Link>
              </li>
              <li>
                {requestHref ? (
                  <a
                    href={requestHref}
                    target={isExternal ? '_blank' : undefined}
                    rel={isExternal ? 'noopener noreferrer' : undefined}
                    className="link-slide text-amber-dark font-medium"
                  >
                    Request pilot access
                  </a>
                ) : (
                  <span className="text-xs leading-relaxed text-slate">
                    {REQUEST_ACCESS_FALLBACK}
                  </span>
                )}
              </li>
            </ul>
          </div>

          {/* Column 4: Trust */}
          <div className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
              Trust
            </h2>
            <ul className="flex flex-col gap-2.5 list-none m-0 p-0 text-sm">
              <li>
                <Link to="/privacy" className="link-slide text-charcoal hover:text-ink">
                  Privacy
                </Link>
              </li>
              <li>
                <a href="#trust" className="link-slide text-charcoal hover:text-ink">
                  AI &amp; classroom safety
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-border-subtle pt-6 flex flex-wrap items-center justify-between gap-4 text-xs text-charcoal/80">
          <p className="tabular-nums">&copy; {year} GapMap</p>

          {showBackToTop && (
            <button
              type="button"
              onClick={handleBackToTop}
              className="press inline-flex items-center gap-1.5 rounded-lg border border-border bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-ink/40 cursor-pointer transition-colors duration-150"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 12.5V3.5M4 7.5L8 3.5L12 7.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Back to top
            </button>
          )}
        </div>
      </div>

      {/* Giant cropped wordmark with amber gap line dipping through it */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative -mb-6 sm:-mb-10 pt-2 overflow-hidden flex items-end justify-center"
      >
        <div className="gm-footer-wordmark relative font-semibold whitespace-nowrap">
          GapMap
          <svg
            viewBox="0 0 600 60"
            fill="none"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 w-full h-12 sm:h-16 text-amber/65"
          >
            <path
              d="M0 24 H210 C255 24 268 50 305 50 C342 50 355 14 400 14 H600"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    </footer>
  )
}
