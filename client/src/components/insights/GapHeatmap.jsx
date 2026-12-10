/**
 * GapHeatmap — student × topic/concept mastery table with sticky student column,
 * sticky column headers, client-side sorting, pending hatch, focus highlight,
 * horizontal scroll fade, and full a11y.
 */
import { useState, useMemo, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import HeatmapLegend from './HeatmapLegend.jsx'
import { HEATMAP_LEVEL_STYLES } from './heatmapStyles.js'
import SegmentedControl from '../common/SegmentedControl.jsx'
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import EmptyState from '../dashboard/EmptyState.jsx'

const EMPTY_LIST = []
const DEFAULT_THRESHOLDS = { strong: 0.8, weak: 0.5 }

const SORT_OPTIONS = [
  { id: 'name', label: 'Name' },
  { id: 'attention', label: 'Needs attention' },
]

const SHORT_LEVEL_LABELS = {
  strong: 'Strong',
  weak: 'Needs work',
  critical: 'Critical',
  none: 'No data',
}

const PENDING_HATCH_GRADIENT =
  'repeating-linear-gradient(-45deg, transparent, transparent 6px, rgba(22, 41, 59, 0.09) 6px, rgba(22, 41, 59, 0.09) 8px)'

function countCriticalCells(student) {
  if (!student?.cells) return 0
  return Object.values(student.cells).filter(cell => cell?.level === 'critical').length
}

function hasStudentData(student) {
  return (student?.answered_count ?? 0) > 0 && student?.overall_accuracy !== null
}

function buildCellAriaLabel(studentName, topicLabel, cell) {
  const level = cell?.level ?? 'none'
  const pending = cell?.pending ?? 0
  const pendingSuffix = pending > 0 ? `, ${pending} awaiting analysis` : ''

  if (level === 'none' || cell?.accuracy === null || cell?.accuracy === undefined) {
    return `${studentName}, ${topicLabel}: No data${pendingSuffix}`
  }
  const pct = Math.round(cell.accuracy * 100)
  const levelText = SHORT_LEVEL_LABELS[level] ?? HEATMAP_LEVEL_STYLES[level]?.label ?? level
  return `${studentName}, ${topicLabel}: ${pct} percent, ${levelText}${pendingSuffix}`
}

function buildFilterSearch({ key, groupBy, quizId }) {
  const params = new URLSearchParams()
  if (key) params.set('key', key)
  if (groupBy && groupBy !== 'topic') params.set('groupBy', groupBy)
  if (quizId) params.set('quizId', quizId)
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export default function GapHeatmap({
  classId,
  heatmap,
  loading = false,
  error = null,
  onRetry,
  groupBy = 'topic',
  quizId = '',
  focusKey = '',
  controls = null,
}) {
  const [sortBy, setSortBy] = useState('name')
  const scrollRef = useRef(null)
  const headerRefs = useRef(new Map())
  const [showRightFade, setShowRightFade] = useState(false)
  const [highlightedKey, setHighlightedKey] = useState('')

  const topics = heatmap?.topics ?? EMPTY_LIST
  const students = heatmap?.students ?? EMPTY_LIST
  const thresholds = heatmap?.thresholds ?? DEFAULT_THRESHOLDS
  const effectiveGroupBy = heatmap?.group_by ?? groupBy
  const unclassifiedCount = heatmap?.unclassified_count ?? 0
  const headingLabel = effectiveGroupBy === 'concept' ? 'Concept mastery' : 'Topic mastery'

  const sortedStudents = useMemo(() => {
    const list = [...students]
    if (sortBy === 'name') {
      list.sort((a, b) => a.full_name.localeCompare(b.full_name))
      return list
    }

    list.sort((a, b) => {
      const aHas = hasStudentData(a)
      const bHas = hasStudentData(b)
      if (aHas !== bHas) return aHas ? -1 : 1
      if (!aHas && !bHas) return a.full_name.localeCompare(b.full_name)

      const critDiff = countCriticalCells(b) - countCriticalCells(a)
      if (critDiff !== 0) return critDiff

      const accDiff = (a.overall_accuracy ?? 1) - (b.overall_accuracy ?? 1)
      if (accDiff !== 0) return accDiff

      return a.full_name.localeCompare(b.full_name)
    })
    return list
  }, [students, sortBy])

  const anySubmissions = useMemo(
    () => students.some(s => (s.answered_count ?? 0) > 0),
    [students]
  )

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    const updateFade = () => {
      const canScrollRight = el.scrollWidth - el.clientWidth - el.scrollLeft > 2
      setShowRightFade(canScrollRight)
    }

    updateFade()
    el.addEventListener('scroll', updateFade, { passive: true })
    window.addEventListener('resize', updateFade)
    return () => {
      el.removeEventListener('scroll', updateFade)
      window.removeEventListener('resize', updateFade)
    }
  }, [loading, topics.length, students.length])

  // Scroll to and briefly highlight a focused column (2s, respecting prefers-reduced-motion)
  useEffect(() => {
    if (!focusKey || loading) return
    const targetEl = headerRefs.current.get(focusKey)
    if (!targetEl) return

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'center',
      })
    }

    setHighlightedKey(focusKey)
    const timer = setTimeout(() => {
      setHighlightedKey('')
    }, 2000)

    return () => clearTimeout(timer)
  }, [focusKey, loading, topics])

  const renderHeaderControls = () => (
    <div className="flex flex-col gap-3 mb-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-medium text-ink">
            {headingLabel}
          </h2>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <span className="text-xs font-medium text-slate">Sort:</span>
          <SegmentedControl
            options={SORT_OPTIONS}
            value={sortBy}
            onChange={setSortBy}
            ariaLabel="Sort students"
            disabled={loading}
          />
        </div>
      </div>

      {controls}
    </div>
  )

  if (error) {
    return (
      <section id="heatmap" aria-label="Mastery heatmap">
        {renderHeaderControls()}
        <ErrorBanner className="flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="text-sm font-semibold underline underline-offset-2 cursor-pointer text-brick"
            >
              Try again
            </button>
          )}
        </ErrorBanner>
      </section>
    )
  }

  if (loading) {
    const skeletonCols = 5
    const skeletonRows = 10
    return (
      <section id="heatmap" aria-label="Mastery heatmap" aria-busy="true">
        {renderHeaderControls()}
        <div className="mb-4">
          <HeatmapLegend thresholds={thresholds} />
        </div>
        <div className="rounded-2xl border border-border bg-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-4 py-3.5 w-48" scope="col">
                    <SkeletonBlock width="72px" height="14px" radius="0.25rem" />
                  </th>
                  {Array.from({ length: skeletonCols }).map((_, i) => (
                    <th key={i} className="px-3 py-3.5 text-center" scope="col">
                      <div className="flex justify-center">
                        <SkeletonBlock width="84px" height="14px" radius="0.25rem" />
                      </div>
                    </th>
                  ))}
                  <th className="px-4 py-3.5 text-right w-24" scope="col">
                    <div className="flex justify-end">
                      <SkeletonBlock width="52px" height="14px" radius="0.25rem" />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: skeletonRows }).map((_, rowIdx) => (
                  <tr
                    key={rowIdx}
                    className="border-b border-border-subtle last:border-b-0"
                  >
                    <th className="text-left px-4 py-3 font-normal" scope="row">
                      <SkeletonBlock width={rowIdx % 2 === 0 ? '128px' : '110px'} height="16px" radius="0.25rem" />
                    </th>
                    {Array.from({ length: skeletonCols }).map((_, colIdx) => (
                      <td key={colIdx} className="px-2 py-2 text-center">
                        <SkeletonBlock width="100%" height="34px" radius="0.375rem" />
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end">
                        <SkeletonBlock width="38px" height="16px" radius="0.25rem" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    )
  }

  if (students.length === 0) {
    return (
      <section id="heatmap" aria-label="Mastery heatmap">
        {renderHeaderControls()}
        <EmptyState
          heading="No students have joined this class yet."
          body="Share your class code so students can join and start answering questions."
        />
      </section>
    )
  }

  if (!anySubmissions) {
    return (
      <section id="heatmap" aria-label="Mastery heatmap">
        {renderHeaderControls()}
        <EmptyState
          heading="Results will appear here once students complete a quiz."
          body="As students submit answers, their accuracy across each topic will show up in this table."
        />
      </section>
    )
  }

  return (
    <section id="heatmap" aria-label="Mastery heatmap">
      {renderHeaderControls()}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <HeatmapLegend thresholds={thresholds} />
        {effectiveGroupBy === 'concept' && unclassifiedCount > 0 && (
          <p className="text-xs text-slate">
            {unclassifiedCount} analysed {unclassifiedCount === 1 ? 'answer is' : 'answers are'} not yet mapped to a concept.
          </p>
        )}
      </div>

      <div className="relative rounded-2xl border border-border bg-surface overflow-hidden">
        <div
          ref={scrollRef}
          className="overflow-x-auto max-h-[540px] overflow-y-auto"
        >
          <table className="w-full border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-border bg-surface">
                <th
                  scope="col"
                  className="sticky left-0 top-0 z-20 text-left px-4 py-3.5 text-xs font-semibold uppercase tracking-wider min-w-[180px] border-r border-border bg-surface text-slate"
                >
                  Student
                </th>

                {topics.map(topic => {
                  const isHighlighted = highlightedKey === topic.key
                  const topicHref = `/class/${classId}/insights/topic${buildFilterSearch({
                    key: topic.key,
                    groupBy: effectiveGroupBy,
                    quizId,
                  })}`

                  return (
                    <th
                      key={topic.key}
                      ref={(el) => {
                        if (el) headerRefs.current.set(topic.key, el)
                        else headerRefs.current.delete(topic.key)
                      }}
                      scope="col"
                      data-focused={isHighlighted ? 'true' : undefined}
                      className={`sticky top-0 z-10 px-3 py-3.5 text-center text-xs font-semibold min-w-[116px] text-ink transition-colors duration-300 ${
                        isHighlighted ? 'bg-amber-light ring-2 ring-inset ring-amber' : 'bg-surface'
                      }`}
                    >
                      <Link
                        to={topicHref}
                        className="inline-block underline-offset-4 hover:underline transition-colors duration-150 rounded px-1 py-0.5 text-ink"
                      >
                        {topic.label}
                      </Link>
                    </th>
                  )
                })}

                <th
                  scope="col"
                  className="sticky top-0 z-10 px-4 py-3.5 text-right text-xs font-semibold uppercase tracking-wider w-24 bg-surface text-slate"
                >
                  Overall
                </th>
              </tr>
            </thead>

            <tbody>
              {sortedStudents.map(student => {
                const overallDisplay =
                  student.overall_accuracy !== null && student.overall_accuracy !== undefined
                    ? `${Math.round(student.overall_accuracy * 100)}%`
                    : '—'
                const overallAria =
                  student.overall_accuracy !== null && student.overall_accuracy !== undefined
                    ? `${student.full_name}, Overall: ${Math.round(student.overall_accuracy * 100)} percent`
                    : `${student.full_name}, Overall: no data`
                const studentHref = `/class/${classId}/insights/students/${student.id}${buildFilterSearch({
                  groupBy: effectiveGroupBy,
                  quizId,
                })}`

                return (
                  <tr
                    key={student.id}
                    className="border-b border-border-subtle last:border-b-0"
                  >
                    <th
                      scope="row"
                      className="sticky left-0 z-10 text-left px-4 py-2.5 text-sm font-medium border-r border-border bg-surface text-ink whitespace-nowrap"
                    >
                      <Link
                        to={studentHref}
                        className="underline-offset-4 hover:underline transition-colors duration-150 rounded py-0.5 text-ink"
                      >
                        {student.full_name}
                      </Link>
                    </th>

                    {topics.map(topic => {
                      const cell = student.cells?.[topic.key] ?? {
                        attempts: 0,
                        correct: 0,
                        pending: 0,
                        accuracy: null,
                        level: 'none',
                      }
                      const levelStyle = HEATMAP_LEVEL_STYLES[cell.level] ?? HEATMAP_LEVEL_STYLES.none
                      const hasPending = (cell.pending ?? 0) > 0
                      const isHighlighted = highlightedKey === topic.key
                      const cellText =
                        cell.level === 'none' || cell.accuracy === null || cell.accuracy === undefined
                          ? '—'
                          : `${Math.round(cell.accuracy * 100)}%`
                      const shortLevel = SHORT_LEVEL_LABELS[cell.level] ?? SHORT_LEVEL_LABELS.none
                      const cellHref = `/class/${classId}/insights/students/${student.id}${buildFilterSearch({
                        key: topic.key,
                        groupBy: effectiveGroupBy,
                        quizId,
                      })}`

                      return (
                        <td
                          key={topic.key}
                          className={`px-2 py-2 text-center transition-colors duration-300 ${
                            isHighlighted ? 'bg-amber-light/50' : ''
                          }`}
                        >
                          <Link
                            to={cellHref}
                            aria-label={buildCellAriaLabel(student.full_name, topic.label, cell)}
                            data-pending={hasPending ? 'true' : undefined}
                            className="block w-full py-2 px-2 rounded-md text-xs font-semibold tabular-nums transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                            style={{
                              backgroundColor: levelStyle.backgroundColor,
                              backgroundImage: hasPending ? PENDING_HATCH_GRADIENT : undefined,
                              color: levelStyle.color,
                            }}
                          >
                            {cellText}
                            <span className="sr-only"> {shortLevel}</span>
                          </Link>
                        </td>
                      )
                    })}

                    <td
                      className="px-4 py-2.5 text-right text-xs font-medium tabular-nums text-slate"
                      aria-label={overallAria}
                    >
                      {overallDisplay}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {showRightFade && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 bottom-0 w-8 bg-gradient-to-l from-surface/95 to-transparent"
          />
        )}
      </div>
    </section>
  )
}
