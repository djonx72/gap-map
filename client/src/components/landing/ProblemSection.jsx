import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const PROBLEM_CARDS = [
  {
    id: 'student-a',
    student: 'Student A',
    mark: '4/10',
    diagnosis: 'Added the denominators as well as the numerators',
    detail: 'Scored 4/10 on fractions quiz — procedural slip when combining unlike fractions.',
  },
  {
    id: 'student-b',
    student: 'Student B',
    mark: '4/10',
    diagnosis: "Hasn't met equivalent fractions yet",
    detail: 'Scored 4/10 on fractions quiz — missing prerequisite concept underneath.',
  },
]

export default function ProblemSection() {
  const reduced = useReducedMotion()
  const sectionRef = useRef(null)
  const hasAutoRevealedRef = useRef(false)
  const [revealed, setRevealed] = useState(() => ({
    'student-a': reduced,
    'student-b': reduced,
  }))

  // Automatically flip both cards once when entering view (or immediately under reduced motion)
  useEffect(() => {
    if (reduced) {
      setRevealed({ 'student-a': true, 'student-b': true })
      hasAutoRevealedRef.current = true
      return undefined
    }

    const el = sectionRef.current
    if (!el || typeof IntersectionObserver === 'undefined' || hasAutoRevealedRef.current) {
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !hasAutoRevealedRef.current) {
            hasAutoRevealedRef.current = true
            setRevealed({ 'student-a': true, 'student-b': true })
            observer.disconnect()
            break
          }
        }
      },
      { threshold: 0.35 }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [reduced])

  const toggleCard = (id) => {
    setRevealed((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby="problem-heading"
      className="gm-cv-section max-w-6xl mx-auto px-6 py-16 md:py-24"
    >
      <div className="max-w-2xl flex flex-col gap-3 mb-10">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
          The problem
        </p>
        <h2
          id="problem-heading"
          className="font-display text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.02em] leading-[1.16] text-ink"
        >
          A mark tells you what went wrong. Not why.
        </h2>
        <p className="text-base leading-relaxed text-charcoal max-w-[60ch]">
          Two students both score 4/10. One mixed up denominators. The other never met equivalent
          fractions. The same mark hides two different lessons.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {PROBLEM_CARDS.map((card) => {
          const showingDiagnosis = Boolean(revealed[card.id])

          return (
            <button
              key={card.id}
              type="button"
              aria-pressed={showingDiagnosis}
              onClick={() => toggleCard(card.id)}
              className="lift press text-left rounded-2xl border border-slate/25 bg-surface p-6 flex flex-col gap-5 cursor-pointer"
              style={{ boxShadow: 'var(--shadow-sm)' }}
            >
              <div className="flex items-center justify-between gap-3 w-full">
                <span className="font-display text-lg font-semibold text-ink">
                  {card.student}
                </span>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-border bg-paper px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">
                    Sample data
                  </span>
                  <span className="text-xs font-medium text-amber-dark">
                    {showingDiagnosis ? 'Show mark' : 'Reveal why'}
                  </span>
                </div>
              </div>

              {/* Both score and diagnosis stay in the DOM; switch via transform + opacity only */}
              <div className="grid w-full min-h-[5.5rem] items-center">
                <div
                  className="col-start-1 row-start-1 flex items-baseline gap-3"
                  style={{
                    opacity: showingDiagnosis ? 0 : 1,
                    transform: showingDiagnosis ? 'translateY(-10px)' : 'translateY(0)',
                    transition: reduced
                      ? 'none'
                      : 'opacity 320ms var(--ease-out), transform 320ms var(--ease-out)',
                    pointerEvents: showingDiagnosis ? 'none' : 'auto',
                  }}
                >
                  <span className="font-display text-5xl font-semibold tracking-[-0.02em] tabular-nums text-ink">
                    {card.mark}
                  </span>
                  <span className="text-sm text-slate">Fractions check-in</span>
                </div>

                <div
                  className="col-start-1 row-start-1 flex flex-col gap-2"
                  style={{
                    opacity: showingDiagnosis ? 1 : 0,
                    transform: showingDiagnosis ? 'translateY(0)' : 'translateY(10px)',
                    transition: reduced
                      ? 'none'
                      : 'opacity 320ms var(--ease-out), transform 320ms var(--ease-out)',
                    pointerEvents: showingDiagnosis ? 'auto' : 'none',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-brick-light px-2 py-0.5 text-xs font-semibold tabular-nums text-brick">
                      {card.mark}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-[0.06em] text-amber-dark">
                      Diagnosis
                    </span>
                  </div>
                  <p className="font-display text-xl font-medium leading-snug text-ink">
                    {card.diagnosis}
                  </p>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      <p className="mt-6 text-sm font-medium text-slate">
        Same mark. Two different lessons.
      </p>
    </section>
  )
}
