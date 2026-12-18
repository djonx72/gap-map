import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import GapMapLogo from '../common/GapMapLogo.jsx'
import { Dialog } from '../feedback/index.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { NAV_LINKS } from './sampleData.js'

/**
 * LandingNav — sticky 72px navigation bar for the public landing page.
 *
 * - Transparent over hero; elevates on scroll (scroll(root) CSS + IO sentinel class).
 * - 2px amber scroll-progress hairline on the bottom edge.
 * - Centre in-page anchors with IntersectionObserver scroll-spy and transform-only underline.
 * - Right CTAs with magnetic pull (<= 6px) on hover-capable pointer-fine devices.
 * - Under 960px: opens a native <Dialog variant="sheet"> with staggered links & CTAs.
 */
export default function LandingNav() {
  const reduced = useReducedMotion()
  const [scrolled, setScrolled] = useState(false)
  const [activeId, setActiveId] = useState(NAV_LINKS[0].id)
  const [menuOpen, setMenuOpen] = useState(false)
  const [underline, setUnderline] = useState({ x: 0, width: 0, ready: false })

  const sentinelRef = useRef(null)
  const navListRef = useRef(null)
  const linkRefs = useRef(new Map())
  const ctaRef = useRef(null)

  // Scroll state sentinel for browsers without scroll() timelines and tests
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || typeof IntersectionObserver === 'undefined') return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setScrolled(!entry.isIntersecting)
        }
      },
      { threshold: 0 }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [])

  // Scroll-spy for section anchors
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined

    const targets = NAV_LINKS.map((item) => document.getElementById(item.id)).filter(Boolean)
    if (targets.length === 0) return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible.length > 0) {
          setActiveId(visible[0].target.id)
        }
      },
      { rootMargin: '-84px 0px -55% 0px', threshold: 0 }
    )

    for (const el of targets) observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Measure sliding underline for active desktop nav link
  const measureUnderline = useCallback(() => {
    const el = linkRefs.current.get(activeId)
    if (!el) return
    const width = el.offsetWidth
    const x = el.offsetLeft
    if (width > 0) {
      setUnderline({ x, width, ready: true })
    }
  }, [activeId])

  useLayoutEffect(() => {
    measureUnderline()
  }, [measureUnderline])

  useEffect(() => {
    const list = navListRef.current
    if (!list || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => measureUnderline())
    ro.observe(list)
    return () => ro.disconnect()
  }, [measureUnderline])

  // Subtle <= 6px magnetic pull on Sign up CTA (hover-capable fine pointer only)
  useEffect(() => {
    if (reduced) return undefined
    const el = ctaRef.current
    if (!el || typeof window === 'undefined') return undefined

    const isHoverFine =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!isHoverFine) return undefined

    let rafId = 0
    let targetX = 0
    let targetY = 0

    const apply = () => {
      rafId = 0
      el.style.setProperty('--mag-x', `${targetX.toFixed(2)}px`)
      el.style.setProperty('--mag-y', `${targetY.toFixed(2)}px`)
    }

    const onMove = (e) => {
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / (rect.width / 2 || 1)))
      const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / (rect.height / 2 || 1)))
      targetX = nx * 5
      targetY = ny * 4
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    const onLeave = () => {
      targetX = 0
      targetY = 0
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
    <>
      <div
        ref={sentinelRef}
        aria-hidden="true"
        data-testid="nav-scroll-sentinel"
        className="pointer-events-none absolute top-0 left-0 h-12 w-px"
      />

      <header
        className={`gm-nav w-full ${scrolled ? 'gm-nav--scrolled' : ''}`.trim()}
        data-scrolled={scrolled ? 'true' : 'false'}
      >
        <div className="max-w-6xl mx-auto px-6 h-full flex items-center justify-between gap-4">
          <Link
            to="/"
            className="shrink-0 rounded focus-visible:outline-2 focus-visible:outline-amber focus-visible:outline-offset-4"
          >
            <GapMapLogo size="md" />
          </Link>

          {/* Desktop in-page anchors */}
          <nav
            aria-label="Primary"
            className="gm-nav-desktop relative items-center gap-6"
            ref={navListRef}
          >
            {NAV_LINKS.map((item) => {
              const isActive = activeId === item.id
              return (
                <a
                  key={item.id}
                  ref={(node) => {
                    if (node) linkRefs.current.set(item.id, node)
                    else linkRefs.current.delete(item.id)
                  }}
                  href={`#${item.id}`}
                  aria-current={isActive ? 'location' : undefined}
                  onClick={() => setActiveId(item.id)}
                  className={`py-1 text-sm font-medium transition-colors duration-150 ${
                    isActive ? 'text-ink' : 'text-charcoal/80 hover:text-ink'
                  }`}
                >
                  {item.label}
                </a>
              )
            })}

            {underline.ready && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-amber rounded-full"
                style={{
                  width: '1px',
                  transformOrigin: 'left center',
                  transform: `translateX(${underline.x}px) scaleX(${underline.width})`,
                  transition: reduced ? 'none' : 'transform var(--dur-base) var(--ease-out)',
                }}
              />
            )}
          </nav>

          {/* Desktop CTAs */}
          <div className="gm-nav-desktop items-center gap-3 shrink-0">
            <Link
              to="/login"
              className="press inline-flex items-center justify-center px-4 py-2 rounded-lg text-sm font-medium text-ink hover:bg-ink/5 transition-colors duration-150"
            >
              Log in
            </Link>
            <Link
              ref={ctaRef}
              to="/signup"
              data-surface="amber"
              className="gm-magnetic inline-flex items-center justify-center px-4 py-2 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover"
            >
              Sign up
            </Link>
          </div>

          {/* Mobile menu trigger (< 960px) */}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            className="gm-nav-mobile press h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface/80 text-ink cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M3.5 6h13M3.5 10h13M3.5 14h13"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div className="gm-nav-progress" aria-hidden="true" />
      </header>

      <Dialog
        open={menuOpen}
        title="Menu"
        variant="sheet"
        showCloseButton
        onClose={() => setMenuOpen(false)}
      >
        <nav aria-label="Mobile navigation" className="stagger flex flex-col gap-2">
          {NAV_LINKS.map((item, idx) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              style={{ '--i': idx }}
              onClick={() => {
                setActiveId(item.id)
                setMenuOpen(false)
              }}
              className="rise font-display text-2xl font-medium text-ink py-2 border-b border-border-subtle hover:text-amber-dark transition-colors duration-150"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="mt-auto pt-6 flex flex-col gap-3">
          <Link
            to="/signup"
            data-surface="amber"
            onClick={() => setMenuOpen(false)}
            className="press inline-flex items-center justify-center px-5 py-3 rounded-lg text-sm font-semibold bg-amber text-white hover:bg-amber-hover transition-colors duration-150"
          >
            Sign up
          </Link>
          <Link
            to="/login"
            onClick={() => setMenuOpen(false)}
            className="press inline-flex items-center justify-center px-5 py-3 rounded-lg text-sm font-semibold bg-transparent text-ink border border-ink hover:bg-ink hover:text-white transition-colors duration-150"
          >
            Log in
          </Link>
        </div>
      </Dialog>
    </>
  )
}
