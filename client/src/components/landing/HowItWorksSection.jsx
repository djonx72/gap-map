import { useEffect, useRef, useState } from 'react'
import Reveal from '../motion/Reveal.jsx'
import { HEATMAP_LEVEL_STYLES } from '../insights/heatmapStyles.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const STORY_STEPS = [
  {
    num: '01',
    title: 'Assess',
    body: 'Teachers build a question bank and publish short quizzes. Students answer multiple-choice, short-answer, long-answer or worked-step questions.',
    summary:
      'Sample question card showing a fractions quiz stem with four options, one selected, and a Draft status chip switching to Published when the teacher publishes the quiz.',
  },
  {
    num: '02',
    title: 'Diagnose',
    body: 'Multiple-choice is marked instantly. Open answers are analysed in the background, and each wrong answer is traced back to the underlying concept.',
    summary:
      'Sample worked answer 1/2 + 1/3 = 2/5 with the faulty step highlighted, linked from Adding fractions with unlike denominators back to the prerequisite concept Equivalent fractions.',
  },
  {
    num: '03',
    title: 'Act',
    body: 'Teachers see a class heatmap, who needs attention, and a short summary: what to teach tomorrow, who to check in with, and a warm-up question.',
    summary:
      'Sample mini class heatmap beside a next-lesson summary card showing a 10-minute teaching action on Equivalent fractions, check-in names Esi M. and Nana Y., and a warm-up question.',
  },
]

const MINI_HEATMAP = [
  [92, 33, 45],
  [88, 25, 50],
  [80, 38, 40],
]

function miniTone(pct) {
  if (pct >= 80) return HEATMAP_LEVEL_STYLES.strong
  if (pct >= 50) return HEATMAP_LEVEL_STYLES.weak
  return HEATMAP_LEVEL_STYLES.critical
}

function SceneAssess({ active, reduced }) {
  const [published, setPublished] = useState(() => reduced)

  useEffect(() => {
    if (reduced) {
      setPublished(true)
      return undefined
    }
    if (!active) {
      setPublished(false)
      return undefined
    }
    const timer = setTimeout(() => setPublished(true), 480)
    return () => clearTimeout(timer)
  }, [active, reduced])

  return (
    <div
      aria-hidden="true"
      className="rounded-2xl border border-slate/25 bg-surface p-5 sm:p-6 flex flex-col gap-4"
      style={{ boxShadow: 'var(--shadow-md)' }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
          Quiz editor &middot; Sample data
        </span>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors duration-200 ${
            published
              ? 'bg-sage-light text-sage-dark border-sage-border'
              : 'bg-paper text-slate border-border'
          }`}
        >
          {published ? 'Published' : 'Draft'}
        </span>
      </div>

      <div className="rounded-xl border border-border bg-paper px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate mb-1">
          Question 1 &middot; MCQ
        </p>
        <p
          className={`text-sm font-medium text-ink ${
            active && !reduced ? 'gm-type-stem' : ''
          }`}
        >
          Which fraction is equivalent to 2/3?
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        {[
          { key: 'A', label: '3/4', correct: false },
          { key: 'B', label: '4/6', correct: true },
          { key: 'C', label: '2/6', correct: false },
          { key: 'D', label: '5/6', correct: false },
        ].map((opt) => (
          <div
            key={opt.key}
            className={`rounded-lg border px-3 py-2 flex items-center justify-between ${
              opt.correct
                ? 'border-sage bg-sage-light/70 text-sage-dark font-semibold'
                : 'border-border bg-surface text-charcoal'
            }`}
          >
            <span className="tabular-nums">
              {opt.key}. {opt.label}
            </span>
            {opt.correct && (
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path
                  d="M3.2 8.4l3.1 3.1 6.5-6.8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        ))}
      </div>

      <div className="pt-1 flex items-center justify-between gap-3">
        <span className="text-xs text-slate">4 questions &middot; JHS 2A Maths</span>
        <span className="inline-flex items-center justify-center rounded-lg bg-amber px-3.5 py-1.5 text-xs font-semibold text-white">
          Publish quiz
        </span>
      </div>
    </div>
  )
}

function SceneDiagnose({ active, reduced }) {
  const drawn = reduced || active

  return (
    <div
      aria-hidden="true"
      className="rounded-2xl border border-slate/25 bg-surface p-5 sm:p-6 flex flex-col gap-5"
      style={{ boxShadow: 'var(--shadow-md)' }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
          Worked-step diagnosis &middot; Sample data
        </span>
        <span className="rounded-full border border-brick/30 bg-brick-light px-2.5 py-0.5 text-[11px] font-semibold text-brick">
          Gap traced
        </span>
      </div>

      {/* Worked answer */}
      <div className="rounded-xl border border-border bg-paper p-4 flex flex-col gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate">
          Student response
        </p>
        <div className="flex flex-wrap items-center gap-2 font-display text-lg text-ink tabular-nums">
          <span>1/2 + 1/3</span>
          <span className="text-slate">=</span>
          <span className="rounded-md border border-brick/40 bg-brick-light px-2 py-0.5 font-semibold text-brick">
            2/5
          </span>
        </div>
        <p className="text-xs text-brick">
          Faulty step: added denominators (2 + 3 = 5) instead of finding a common denominator.
        </p>
      </div>

      {/* Concept chip -> drawn connector -> prerequisite chip */}
      <div className="flex flex-col items-start gap-2">
        <div className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-ink">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate block">
            Surface skill
          </span>
          Adding fractions with unlike denominators
        </div>

        <svg width="24" height="28" viewBox="0 0 24 28" fill="none" className="ml-6 text-amber">
          <path
            d="M12 2 V24 M7 19 L12 24 L17 19"
            pathLength={1}
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              strokeDasharray: 1,
              strokeDashoffset: drawn ? 0 : 1,
              transition: reduced ? 'none' : 'stroke-dashoffset 450ms var(--ease-out) 120ms',
            }}
          />
        </svg>

        <div className="rounded-xl border border-amber bg-amber-light px-3.5 py-2 text-xs font-semibold text-ink">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-dark block">
            Prerequisite concept
          </span>
          Equivalent fractions
        </div>
      </div>
    </div>
  )
}

function SceneAct() {
  return (
    <div
      aria-hidden="true"
      className="rounded-2xl border border-slate/25 bg-surface p-5 sm:p-6 flex flex-col gap-4"
      style={{ boxShadow: 'var(--shadow-md)' }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
          Next-lesson summary &middot; Sample data
        </span>
        <span className="rounded-full border border-border bg-paper px-2.5 py-0.5 text-[11px] font-medium text-charcoal tabular-nums">
          about 10 minutes
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
        {/* Mini heatmap */}
        <div className="sm:col-span-5 rounded-xl border border-border bg-paper p-3 flex flex-col gap-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate mb-1">
            Class heatmap
          </p>
          {MINI_HEATMAP.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-3 gap-1">
              {row.map((pct, cIdx) => {
                const style = miniTone(pct)
                return (
                  <div
                    key={cIdx}
                    className="rounded border py-1 text-center text-[11px] font-semibold tabular-nums"
                    style={{
                      backgroundColor: style.backgroundColor,
                      color: style.color,
                      borderColor: cIdx === 1 ? 'var(--color-amber)' : style.borderColor,
                    }}
                  >
                    {pct}%
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        {/* Summary card mirroring ReportPanel */}
        <div className="sm:col-span-7 flex flex-col gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-dark">
              What to teach tomorrow
            </p>
            <p className="font-display text-base font-semibold text-ink leading-snug mt-0.5">
              Reteach equivalent fractions visually before adding unlike denominators
            </p>
          </div>

          <div className="rounded-lg border border-border-subtle bg-paper px-3 py-2 text-xs text-charcoal">
            <span className="font-semibold text-ink">Check in with:</span> Esi M., Nana Y.
          </div>

          <div className="rounded-lg border border-amber/40 bg-amber-light/60 px-3 py-2 text-xs text-ink">
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-dark block mb-0.5">
              Warm-up question
            </span>
            Shade 1/2 and 2/4 on two equal bars. Why do they cover the same length?
          </div>
        </div>
      </div>
    </div>
  )
}

export default function HowItWorksSection() {
  const reduced = useReducedMotion()
  const [activeStep, setActiveStep] = useState(0)
  const stepRefs = useRef([])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined
    const nodes = stepRefs.current.filter(Boolean)
    if (nodes.length === 0) return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute('data-step-index'))
            if (Number.isInteger(idx)) {
              setActiveStep(idx)
            }
          }
        }
      },
      { rootMargin: '-40% 0px -40% 0px', threshold: 0 }
    )

    for (const node of nodes) observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const renderScene = (idx, isActive) => {
    if (idx === 0) return <SceneAssess active={isActive} reduced={reduced} />
    if (idx === 1) return <SceneDiagnose active={isActive} reduced={reduced} />
    return <SceneAct />
  }

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      data-active-step={activeStep}
      className="gm-cv-section border-t border-border bg-surface"
    >
      <div className="max-w-6xl mx-auto px-6 py-16 md:py-24">
        <div className="max-w-2xl flex flex-col gap-3 mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
            How it works
          </p>
          <h2
            id="how-heading"
            className="font-display text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.02em] leading-[1.16] text-ink"
          >
            How it works
          </h2>
        </div>

        {/* Desktop scrollytelling (>= 960px) */}
        <div className="gm-story-desktop grid-cols-12 gap-10 items-start">
          {/* Left column: progress rail + 3 step blocks */}
          <div className="col-span-5 relative flex gap-6">
            {/* Scroll-driven vertical progress rail */}
            <div className="relative w-5 shrink-0 flex flex-col items-center py-6" aria-hidden="true">
              <div className="sticky top-32 flex flex-col items-center gap-12">
                <div className="relative w-[2px] h-32 rounded-full bg-border overflow-hidden">
                  <div
                    className="gm-story-rail-fill h-full w-full bg-amber origin-top"
                    style={{
                      transform: `scaleY(${(activeStep + 1) / STORY_STEPS.length})`,
                      transition: reduced ? 'none' : 'transform 260ms var(--ease-out)',
                    }}
                  />
                </div>
                <div className="absolute inset-y-0 flex flex-col justify-between items-center">
                  {STORY_STEPS.map((s, idx) => (
                    <span
                      key={s.num}
                      className={`h-2.5 w-2.5 rounded-full border transition-colors duration-200 ${
                        idx <= activeStep
                          ? 'bg-amber border-amber'
                          : 'bg-surface border-slate/40'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <ol className="flex-1 flex flex-col list-none m-0 p-0">
              {STORY_STEPS.map((step, idx) => {
                const isActive = activeStep === idx
                return (
                  <li
                    key={step.num}
                    ref={(el) => {
                      stepRefs.current[idx] = el
                    }}
                    data-step-index={idx}
                    className="min-h-[76vh] flex flex-col justify-center py-10"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveStep(idx)}
                      aria-current={isActive ? 'step' : undefined}
                      className={`text-left flex flex-col gap-3 rounded-2xl p-4 -mx-4 transition-opacity duration-200 cursor-pointer ${
                        isActive ? 'opacity-100' : 'opacity-65 hover:opacity-90'
                      }`}
                    >
                      <span className="font-display text-2xl font-medium tabular-nums text-amber leading-none">
                        {step.num}
                      </span>
                      <h3 className="font-display text-2xl font-semibold text-ink">
                        {step.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-charcoal max-w-[44ch]">
                        {step.body}
                      </p>
                    </button>
                    <p className="sr-only">{step.summary}</p>
                  </li>
                )
              })}
            </ol>
          </div>

          {/* Sticky right visual panel */}
          <div className="col-span-7 sticky top-28 py-8">
            <div className="grid">
              {STORY_STEPS.map((step, idx) => {
                const isActive = activeStep === idx
                return (
                  <div
                    key={step.num}
                    data-testid={`story-scene-${idx}`}
                    data-active={isActive ? 'true' : 'false'}
                    className="col-start-1 row-start-1"
                    style={{
                      opacity: isActive ? 1 : 0,
                      transform: isActive ? 'translateY(0)' : 'translateY(8px)',
                      transition: reduced
                        ? 'none'
                        : 'opacity 260ms var(--ease-out), transform 260ms var(--ease-out)',
                      pointerEvents: isActive ? 'auto' : 'none',
                    }}
                  >
                    {renderScene(idx, isActive)}
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Mobile stacked layout (< 960px, no sticky) */}
        <ol className="gm-story-mobile flex-col gap-12 list-none m-0 p-0">
          {STORY_STEPS.map((step, idx) => (
            <li key={step.num} className="flex flex-col gap-5">
              <div className="flex flex-col gap-2.5">
                <span className="font-display text-2xl font-medium tabular-nums text-amber leading-none">
                  {step.num}
                </span>
                <h3 className="font-display text-xl font-semibold text-ink">
                  {step.title}
                </h3>
                <p className="text-sm leading-relaxed text-charcoal max-w-[56ch]">
                  {step.body}
                </p>
              </div>
              <Reveal index={idx}>
                {renderScene(idx, true)}
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
