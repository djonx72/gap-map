import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const CHAIN_NODES = [
  {
    id: 'balancing',
    roleLabel: 'Symptom',
    subject: 'Integrated Science',
    concept: 'Balancing chemical equations',
    description:
      'Student struggles to pick whole-number coefficients that keep atom counts equal on both sides.',
  },
  {
    id: 'linear',
    roleLabel: 'Underlying skill',
    subject: 'Mathematics',
    concept: 'Solving linear equations',
    description:
      'Balancing coefficients requires keeping both sides of an equation in proportion as terms change.',
  },
  {
    id: 'fractions',
    roleLabel: 'Root cause',
    subject: 'Mathematics',
    concept: 'Fractions',
    description:
      'Scaling ratios without breaking equivalence depends directly on comfort with equivalent fractions.',
  },
]

export default function RootCauseSection() {
  const reduced = useReducedMotion()
  const sectionRef = useRef(null)
  const [litCount, setLitCount] = useState(() => (reduced ? CHAIN_NODES.length : 0))
  const [expandedId, setExpandedId] = useState('fractions')

  useEffect(() => {
    if (reduced) {
      setLitCount(CHAIN_NODES.length)
      return undefined
    }

    const el = sectionRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setLitCount(CHAIN_NODES.length)
      return undefined
    }

    const timers = []
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setLitCount(1)
            timers.push(setTimeout(() => setLitCount(2), 180))
            timers.push(setTimeout(() => setLitCount(3), 360))
            observer.disconnect()
            break
          }
        }
      },
      { threshold: 0.25 }
    )

    observer.observe(el)
    return () => {
      observer.disconnect()
      for (const t of timers) clearTimeout(t)
    }
  }, [reduced])

  return (
    <section
      id="root-cause"
      ref={sectionRef}
      aria-labelledby="root-cause-heading"
      className="gm-cv-section max-w-6xl mx-auto px-6 py-16 md:py-24"
    >
      <div className="max-w-2xl flex flex-col gap-3 mb-12">
        <div className="flex items-center gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
            Root cause
          </p>
          <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">
            Example
          </span>
        </div>
        <h2
          id="root-cause-heading"
          className="font-display text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.02em] leading-[1.16] text-ink"
        >
          Wrong answers rarely start where they show up.
        </h2>
        <p className="text-base leading-relaxed text-charcoal max-w-[60ch]">
          A student struggles with balancing chemical equations. GapMap follows the prerequisites
          back to the skill underneath, even across subjects.
        </p>
      </div>

      <ol
        aria-label="Prerequisite concept chain from symptom to root cause"
        className="flex flex-col md:flex-row md:items-stretch gap-0 list-none m-0 p-0"
      >
        {CHAIN_NODES.map((node, idx) => {
          const isLit = reduced || litCount > idx
          const isRoot = idx === CHAIN_NODES.length - 1
          const isExpanded = expandedId === node.id

          return (
            <li
              key={node.id}
              className="flex flex-col md:flex-row md:items-center flex-1 min-w-0"
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => setExpandedId(isExpanded ? null : node.id)}
                className={`lift press w-full h-full text-left rounded-2xl border p-5 flex flex-col gap-2 cursor-pointer transition-[border-color,background-color,box-shadow] duration-200 ${
                  isLit && isRoot
                    ? 'border-amber bg-amber-light/65'
                    : isLit
                      ? 'border-ink/30 bg-surface'
                      : 'border-border bg-surface/80'
                }`}
                style={{ boxShadow: isLit ? 'var(--shadow-sm)' : 'none' }}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${
                      isRoot ? 'text-amber-dark' : 'text-slate'
                    }`}
                  >
                    {node.subject}
                  </span>
                  <span className="text-[11px] font-medium text-slate">
                    {node.roleLabel}
                  </span>
                </div>

                <span className="font-display text-lg font-semibold text-ink leading-snug">
                  {node.concept}
                </span>

                {/* Single permitted layout transition: grid-template-rows 0fr -> 1fr */}
                <div
                  className="grid w-full"
                  style={{
                    gridTemplateRows: isExpanded ? '1fr' : '0fr',
                    transition: reduced ? 'none' : 'grid-template-rows 220ms var(--ease-out)',
                  }}
                >
                  <div className="overflow-hidden">
                    <p className="pt-2 text-xs leading-relaxed text-charcoal">
                      {node.description}
                    </p>
                  </div>
                </div>
              </button>

              {idx < CHAIN_NODES.length - 1 && (
                <>
                  {/* Horizontal connector on desktop */}
                  <div
                    aria-hidden="true"
                    className="hidden md:flex items-center justify-center w-10 shrink-0 text-amber"
                  >
                    <svg width="36" height="16" viewBox="0 0 36 16" fill="none">
                      <path
                        d="M2 8 H32 M26 3 L32 8 L26 13"
                        pathLength={1}
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="gm-chain-connector"
                        style={{
                          strokeDasharray: 1,
                          strokeDashoffset: reduced || litCount > idx + 1 ? 0 : 1,
                          transition: reduced
                            ? 'none'
                            : 'stroke-dashoffset 320ms var(--ease-out)',
                        }}
                      />
                    </svg>
                  </div>

                  {/* Vertical downward connector on mobile */}
                  <div
                    aria-hidden="true"
                    className="flex md:hidden items-center justify-center h-9 text-amber"
                  >
                    <svg width="16" height="32" viewBox="0 0 16 32" fill="none">
                      <path
                        d="M8 2 V28 M3 22 L8 28 L13 22"
                        pathLength={1}
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="gm-chain-connector"
                        style={{
                          strokeDasharray: 1,
                          strokeDashoffset: reduced || litCount > idx + 1 ? 0 : 1,
                          transition: reduced
                            ? 'none'
                            : 'stroke-dashoffset 320ms var(--ease-out)',
                        }}
                      />
                    </svg>
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
