import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { getRequestAccessHref, REQUEST_ACCESS_FALLBACK } from '../../lib/requestAccess.js'

export default function FinalCtaSection() {
  const reduced = useReducedMotion()
  const ctaRef = useRef(null)
  const requestHref = getRequestAccessHref()
  const isExternal = Boolean(requestHref && !requestHref.startsWith('mailto:'))

  // <= 6px magnetic pull on hover-capable fine-pointer devices
  useEffect(() => {
    if (reduced) return undefined
    const el = ctaRef.current
    if (!el || typeof window === 'undefined') return undefined

    const isHoverFine =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!isHoverFine) return undefined

    let rafId = 0
    let tx = 0
    let ty = 0

    const apply = () => {
      rafId = 0
      el.style.setProperty('--mag-x', `${tx.toFixed(2)}px`)
      el.style.setProperty('--mag-y', `${ty.toFixed(2)}px`)
    }

    const onMove = (e) => {
      const rect = el.getBoundingClientRect()
      const nx = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2 || 1)))
      const ny = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2 || 1)))
      tx = nx * 5
      ty = ny * 4
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    const onLeave = () => {
      tx = 0
      ty = 0
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerleave', onLeave, { passive: true })
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [reduced])

  return (
    <section
      aria-labelledby="closing-heading"
      className="gm-cv-section relative overflow-hidden bg-ink text-paper"
    >
      {/* Faint dot field + contour lines + one <=14% amber radial glow */}
      <div className="gm-cta-dots pointer-events-none absolute inset-0" aria-hidden="true" />
      <svg
        viewBox="0 0 1200 320"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full text-paper/[0.06]"
      >
        <path d="M-40 250 C 260 190, 480 280, 780 210 S 1060 140, 1240 190" stroke="currentColor" strokeWidth="1.2" />
        <path d="M-40 150 C 280 90, 520 180, 820 110 S 1080 50, 1240 100" stroke="currentColor" strokeWidth="1.2" />
      </svg>
      <div className="gm-cta-glow pointer-events-none absolute inset-0" aria-hidden="true" />

      <div className="relative max-w-6xl mx-auto px-6 py-16 md:py-24 flex flex-col items-start md:items-center md:text-center gap-6">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-paper/70">
          Diagnoses are AI-assisted; teachers stay in charge.
        </p>

        <h2
          id="closing-heading"
          className="font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold tracking-[-0.02em] leading-[1.12] text-paper max-w-[20ch]"
        >
          Start mapping your class&apos;s gaps.
        </h2>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            ref={ctaRef}
            to="/signup"
            data-surface="amber"
            className="gm-magnetic inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover"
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

        <p className="text-xs leading-relaxed text-paper/75">
          {requestHref ? (
            <a
              href={requestHref}
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
              className="link-slide font-medium text-paper"
            >
              Request pilot access
            </a>
          ) : (
            <span>{REQUEST_ACCESS_FALLBACK}</span>
          )}
        </p>
      </div>
    </section>
  )
}
