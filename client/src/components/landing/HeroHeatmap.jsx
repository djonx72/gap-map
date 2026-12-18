import { useEffect, useRef, useState } from 'react'
import { HEATMAP_LEVEL_STYLES } from '../insights/heatmapStyles.js'
import { loadAnime } from '../../lib/motion.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import {
  HERO_CONCEPTS,
  HERO_ROWS,
  HERO_GAP_COLUMN_INDEX,
  HERO_TOUR_STOPS,
  getCellDiagnosisNote,
} from './sampleData.js'

function getCellStyle(pct) {
  if (pct >= 80) return HEATMAP_LEVEL_STYLES.strong
  if (pct >= 50) return HEATMAP_LEVEL_STYLES.weak
  return HEATMAP_LEVEL_STYLES.critical
}

/**
 * HeroHeatmap — interactive sample class concept heatmap for the landing hero.
 *
 * - Lazy anime.js v4 intro choreography (diagonal cell wave <= 600ms, column outline, callout slide).
 * - Idle auto-tour across 3 cells (pauses off-screen & when tab hidden; overridden by pointer hover).
 * - Subtle <= 2.5deg card tilt on hover-capable fine-pointer devices.
 * - Entire visual mock is aria-hidden and non-focusable, paired with an sr-only summary.
 * - Static and final immediately under prefers-reduced-motion.
 */
export default function HeroHeatmap() {
  const reduced = useReducedMotion()
  const stageRef = useRef(null)
  const cardRef = useRef(null)
  const cellRefs = useRef([])
  const pctRefs = useRef([])

  const [inView, setInView] = useState(true)
  const [introDone, setIntroDone] = useState(() => reduced)
  const [highlightCol, setHighlightCol] = useState(() => reduced)
  const [showCallout, setShowCallout] = useState(() => reduced)
  const [tourIndex, setTourIndex] = useState(0)
  const [hoveredCell, setHoveredCell] = useState(null)

  // Track off-screen state to pause ambient auto-tour
  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting)
        }
      },
      { threshold: 0.1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Load choreography via lazy anime.js v4
  useEffect(() => {
    if (reduced) {
      setIntroDone(true)
      setHighlightCol(true)
      setShowCallout(true)
      return undefined
    }

    let cancelled = false
    let tl = null

    const runIntro = async () => {
      try {
        const { createTimeline, stagger } = await loadAnime()
        if (cancelled) return

        const cells = cellRefs.current.filter(Boolean)
        const pctNodes = pctRefs.current.filter(Boolean)
        const targets = HERO_ROWS.flatMap((row) => row.scores)
        const lastWritten = new Array(targets.length).fill(-1)
        const progressProxy = { t: 0 }

        tl = createTimeline({
          defaults: { ease: 'outExpo' },
          onComplete: () => {
            if (!cancelled) {
              setIntroDone(true)
            }
          },
        })

        tl.add(
          cells,
          {
            scale: [0.9, 1],
            duration: 320,
            delay: stagger(20, { grid: [HERO_CONCEPTS.length, HERO_ROWS.length], from: 'first' }),
          },
          0
        )
        tl.add(
          progressProxy,
          {
            t: [0, 1],
            duration: 460,
            ease: 'outQuad',
            onUpdate: () => {
              if (cancelled) return
              for (let i = 0; i < pctNodes.length; i++) {
                const val = Math.round(targets[i] * progressProxy.t)
                if (val !== lastWritten[i]) {
                  lastWritten[i] = val
                  pctNodes[i].textContent = `${val}%`
                }
              }
            },
            onComplete: () => {
              if (cancelled) return
              for (let i = 0; i < pctNodes.length; i++) {
                pctNodes[i].textContent = `${targets[i]}%`
              }
            },
          },
          0
        )
        tl.call(() => {
          if (!cancelled) setHighlightCol(true)
        }, 420)
        tl.call(() => {
          if (!cancelled) setShowCallout(true)
        }, 560)
      } catch {
        if (!cancelled) {
          setHighlightCol(true)
          setShowCallout(true)
          setIntroDone(true)
        }
      }
    }

    runIntro()
    return () => {
      cancelled = true
      if (tl && typeof tl.pause === 'function') tl.pause()
    }
  }, [reduced])

  // Idle auto-tour (pauses off-screen, when document.hidden, under reduced motion, or while hovering)
  useEffect(() => {
    if (reduced || !introDone || !inView || hoveredCell) return undefined

    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      setTourIndex((prev) => (prev + 1) % HERO_TOUR_STOPS.length)
    }, 3200)

    return () => clearInterval(id)
  }, [reduced, introDone, inView, hoveredCell])

  // Desktop hover tilt (<= 2.5 deg) on hover-capable fine-pointer devices only
  useEffect(() => {
    if (reduced) return undefined
    const card = cardRef.current
    if (!card || typeof window === 'undefined') return undefined

    const isHoverFine =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!isHoverFine) return undefined

    let rafId = 0
    let rx = 0
    let ry = 0

    const apply = () => {
      rafId = 0
      card.style.setProperty('--tilt-x', `${rx.toFixed(2)}deg`)
      card.style.setProperty('--tilt-y', `${ry.toFixed(2)}deg`)
    }

    const onMove = (e) => {
      const rect = card.getBoundingClientRect()
      const px = ((e.clientX - rect.left) / (rect.width || 1) - 0.5) * 2
      const py = ((e.clientY - rect.top) / (rect.height || 1) - 0.5) * 2
      rx = -py * 2.5
      ry = px * 2.5
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    const onLeave = () => {
      rx = 0
      ry = 0
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    card.addEventListener('pointermove', onMove, { passive: true })
    card.addEventListener('pointerleave', onLeave, { passive: true })
    return () => {
      card.removeEventListener('pointermove', onMove)
      card.removeEventListener('pointerleave', onLeave)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [reduced])

  const activeSpot = hoveredCell || (!reduced && introDone ? HERO_TOUR_STOPS[tourIndex] : null)
  const activeTooltip = activeSpot
    ? (() => {
        const row = HERO_ROWS[activeSpot.row]
        const concept = HERO_CONCEPTS[activeSpot.col]
        const pct = row?.scores[activeSpot.col]
        if (!row || !concept || typeof pct !== 'number') return null
        const note = getCellDiagnosisNote(activeSpot.row, activeSpot.col, pct)
        const conceptFull = concept === 'Equiv. fractions' ? 'Equivalent fractions' : concept
        return `${row.name} · ${conceptFull} · ${pct}% · ${note}`
      })()
    : null

  return (
    <div ref={stageRef} className="gm-tilt-stage relative">
      {/* Visually hidden accessible summary */}
      <p className="sr-only">
        Sample class concept heatmap for JHS 2A Mathematics showing six students across five
        concepts: Place value, Equivalent fractions, Adding fractions, Linear equations, and
        Ratios. Four of six students score below 50% in Equivalent fractions (25% to 42%),
        identifying it as the primary concept gap to reteach.
      </p>

      <div
        ref={cardRef}
        aria-hidden="true"
        className="gm-tilt-card rounded-2xl border border-slate/25 bg-surface overflow-hidden"
        style={{ boxShadow: 'var(--shadow-lg)' }}
      >
        {/* Dark header strip */}
        <div className="bg-ink px-5 py-3.5 flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-paper truncate">
            JHS 2A Mathematics <span className="text-slate mx-1">&middot;</span> Class concept heatmap
          </p>
          <span className="shrink-0 rounded-full border border-paper/20 bg-paper/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-paper/90">
            Sample data
          </span>
        </div>

        {/* 6x5 heatmap grid */}
        <div
          className="p-4 sm:p-5 overflow-x-auto"
          onMouseLeave={() => setHoveredCell(null)}
        >
          <table className="w-full border-separate border-spacing-1.5 text-xs">
            <thead>
              <tr>
                <th className="text-left font-medium text-slate pb-1.5 pr-2 whitespace-nowrap">
                  Student
                </th>
                {HERO_CONCEPTS.map((concept, colIdx) => {
                  const isGapCol = colIdx === HERO_GAP_COLUMN_INDEX
                  return (
                    <th
                      key={concept}
                      className={`text-center pb-1.5 px-1 whitespace-nowrap transition-colors duration-200 ${
                        isGapCol && highlightCol
                          ? 'text-ink font-semibold'
                          : 'text-slate font-medium'
                      }`}
                    >
                      {concept}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {HERO_ROWS.map((row, rowIdx) => (
                <tr key={row.name}>
                  <td className="font-medium text-ink pr-2 py-1 whitespace-nowrap">
                    {row.name}
                  </td>
                  {row.scores.map((pct, colIdx) => {
                    const flatIdx = rowIdx * HERO_CONCEPTS.length + colIdx
                    const cellStyle = getCellStyle(pct)
                    const isGapCol = colIdx === HERO_GAP_COLUMN_INDEX
                    const isFocusedCell =
                      activeSpot && activeSpot.row === rowIdx && activeSpot.col === colIdx

                    return (
                      <td key={`${row.name}-${colIdx}`} className="p-0">
                        <div
                          ref={(el) => {
                            cellRefs.current[flatIdx] = el
                          }}
                          onMouseEnter={() => setHoveredCell({ row: rowIdx, col: colIdx })}
                          className="rounded-lg border text-center py-2 px-1.5 font-semibold tabular-nums transition-[box-shadow,border-color,transform] duration-200"
                          style={{
                            backgroundColor: cellStyle.backgroundColor,
                            color: cellStyle.color,
                            borderColor: isFocusedCell
                              ? 'var(--color-ink)'
                              : isGapCol && highlightCol
                                ? 'var(--color-amber)'
                                : cellStyle.borderColor,
                            boxShadow: isFocusedCell
                              ? '0 0 0 2px rgba(22, 41, 59, 0.2)'
                              : isGapCol && highlightCol
                                ? '0 0 0 1px rgba(226, 150, 60, 0.45)'
                                : 'none',
                            transform: isFocusedCell && !reduced ? 'scale(1.04)' : 'none',
                          }}
                        >
                          <span
                            ref={(el) => {
                              pctRefs.current[flatIdx] = el
                            }}
                          >
                            {pct}%
                          </span>
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {/* Active cell diagnostic tooltip strip */}
          <div className="mt-3 min-h-[2rem] flex items-center">
            {activeTooltip ? (
              <div className="w-full rounded-lg border border-border bg-paper px-3 py-1.5 text-xs text-ink flex items-center gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />
                <span className="truncate">{activeTooltip}</span>
              </div>
            ) : (
              <div className="w-full rounded-lg border border-transparent px-3 py-1.5 text-xs text-slate">
                Hover any cell to inspect concept-level diagnosis.
              </div>
            )}
          </div>
        </div>

        {/* Callout card with drawn leader line */}
        <div
          className="border-t border-border bg-amber-light/70 px-5 py-3.5 flex items-center gap-3"
          style={{
            opacity: showCallout ? 1 : 0,
            transform: showCallout ? 'translateY(0)' : 'translateY(6px)',
            transition: reduced
              ? 'none'
              : 'opacity 320ms var(--ease-out), transform 320ms var(--ease-out)',
          }}
        >
          <svg
            width="28"
            height="18"
            viewBox="0 0 28 18"
            fill="none"
            className="shrink-0 text-amber-dark"
          >
            <path
              d="M2 2 V12 H24"
              pathLength={1}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                strokeDasharray: 1,
                strokeDashoffset: showCallout ? 0 : 1,
                transition: reduced ? 'none' : 'stroke-dashoffset 400ms var(--ease-out)',
              }}
            />
            <circle cx="24" cy="12" r="2.2" fill="currentColor" />
          </svg>
          <p className="text-xs sm:text-sm font-medium text-ink leading-snug">
            <strong className="font-semibold text-amber-dark">Gap detected:</strong>{' '}
            Equivalent fractions. 4 of 6 students below 50%.
          </p>
        </div>
      </div>
    </div>
  )
}
