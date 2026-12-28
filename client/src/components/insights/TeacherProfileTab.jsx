import { useCallback } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'
import EmptyState from '../dashboard/EmptyState.jsx'
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import LevelChip from './LevelChip.jsx'
import GrowBar from './GrowBar.jsx'
import { useAsync } from '../../hooks/useAsync.js'
import { getClassStudentProfile } from '../../services/profileApi.js'

const PROFILE_TO_CHIP_LEVEL = {
  strong: 'strong',
  developing: 'weak',
  gap: 'critical',
  not_enough_data: 'none',
}

const BAR_CLASS = {
  strong: 'bg-sage',
  developing: 'bg-amber',
  gap: 'bg-brick',
}

function PrerequisiteTree({ nodes = [], depth = 0 }) {
  if (!Array.isArray(nodes) || nodes.length === 0) return null
  return (
    <ul
      className={`list-none m-0 p-0 flex flex-col gap-2 ${
        depth > 0 ? 'ml-5 pl-3 border-l border-border-subtle mt-2' : 'mt-2'
      }`}
    >
      {nodes.map((node) => (
        <li key={`${depth}-${node.concept_id}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-charcoal">{node.name}</span>
            <LevelChip level={PROFILE_TO_CHIP_LEVEL[node.level] ?? 'none'} />
          </div>
          {Array.isArray(node.prerequisites) && node.prerequisites.length > 0 && (
            <PrerequisiteTree nodes={node.prerequisites} depth={depth + 1} />
          )}
        </li>
      ))}
    </ul>
  )
}

function TeacherConceptRow({ concept }) {
  const hasScore = concept.level !== 'not_enough_data' && concept.score !== null && concept.score !== undefined
  const pct = hasScore ? Math.round(Number(concept.score) * 100) : 0
  const rootGaps = Array.isArray(concept.root_gaps) ? concept.root_gaps : []
  const prerequisites = Array.isArray(concept.prerequisites) ? concept.prerequisites : []

  return (
    <div className="py-4 first:pt-0 last:pb-0 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-ink">{concept.name}</span>
          <LevelChip level={PROFILE_TO_CHIP_LEVEL[concept.level] ?? 'none'} />
        </div>
        {hasScore && (
          <span className="text-xs font-medium text-slate tabular-nums">
            {pct}% · {concept.answers ?? 0} answers
          </span>
        )}
      </div>

      {hasScore && (
        <GrowBar
          ratio={pct / 100}
          fillClass={BAR_CLASS[concept.level] ?? 'bg-slate/30'}
          heightClass="h-1.5"
        />
      )}

      {concept.level === 'gap' && rootGaps.length > 0 && (
        <div className="rounded-lg bg-paper border border-border-subtle px-3.5 py-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate mb-1.5">
            Recent root gaps
          </p>
          <ul className="list-disc pl-4 m-0 flex flex-col gap-1 text-xs text-charcoal">
            {rootGaps.map((gap, i) => (
              <li key={i}>{gap}</li>
            ))}
          </ul>
        </div>
      )}

      {concept.level === 'gap' && prerequisites.length > 0 && (
        <div className="pt-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate">
            Prerequisite chain
          </p>
          <PrerequisiteTree nodes={prerequisites} />
        </div>
      )}
    </div>
  )
}

export default function TeacherProfileTab({ classId, studentId }) {
  const loadProfile = useCallback(
    () => getClassStudentProfile({ classId, studentId }),
    [classId, studentId]
  )
  const { data, loading, error, reload } = useAsync(loadProfile)

  if (loading) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <SkeletonBlock index={0} height="120px" radius="1rem" />
        <SkeletonBlock index={1} height="120px" radius="1rem" />
      </div>
    )
  }

  if (error) {
    return (
      <ErrorBanner className="flex flex-wrap items-center justify-between gap-3">
        <span>{error}</span>
        <button
          type="button"
          onClick={reload}
          className="inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-2 cursor-pointer text-brick bg-transparent border-0 p-0"
        >
          <RefreshCw size={14} aria-hidden="true" /> Try again
        </button>
      </ErrorBanner>
    )
  }

  const bySubject = data?.by_subject && typeof data.by_subject === 'object' ? data.by_subject : {}
  const subjectNames = Object.keys(bySubject).sort((a, b) => a.localeCompare(b))
  const notEnoughData = Array.isArray(data?.not_enough_data) ? data.not_enough_data : []
  const hasAnyEvidence = subjectNames.some((s) => (bySubject[s] ?? []).length > 0)

  return (
    <div className="flex flex-col gap-6">
      <p className="text-xs text-slate">
        Based on quizzes and diagnostics in this class only. Practice activity is not included.
      </p>

      {!hasAnyEvidence ? (
        <EmptyState
          heading="Not enough concept evidence yet"
          body="Once this student has enough analysed answers linked to concepts in this class, their profile will appear here."
        />
      ) : (
        subjectNames.map((subject) => {
          const concepts = Array.isArray(bySubject[subject]) ? bySubject[subject] : []
          const gaps = concepts.filter((c) => c.level === 'gap')
          const developing = concepts.filter((c) => c.level === 'developing')
          const strong = concepts.filter((c) => c.level === 'strong')

          return (
            <section key={subject} aria-label={subject} className="flex flex-col gap-4">
              <h2 className="font-display text-xl font-medium text-ink">{subject}</h2>

              {gaps.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-brick mb-4">
                    Worth working on
                  </h3>
                  <div className="flex flex-col divide-y divide-border-subtle">
                    {gaps.map((c) => (
                      <TeacherConceptRow key={c.concept_id} concept={c} />
                    ))}
                  </div>
                </div>
              )}

              {developing.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-dark mb-4">
                    Getting there
                  </h3>
                  <div className="flex flex-col divide-y divide-border-subtle">
                    {developing.map((c) => (
                      <TeacherConceptRow key={c.concept_id} concept={c} />
                    ))}
                  </div>
                </div>
              )}

              {strong.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-dark mb-4">
                    Strong
                  </h3>
                  <div className="flex flex-col divide-y divide-border-subtle">
                    {strong.map((c) => (
                      <TeacherConceptRow key={c.concept_id} concept={c} />
                    ))}
                  </div>
                </div>
              )}
            </section>
          )
        })
      )}

      {notEnoughData.length > 0 && (
        <details className="rounded-2xl border border-border bg-surface p-5 group">
          <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-sm font-medium text-charcoal">
            <span className="tabular-nums">Not enough data yet ({notEnoughData.length})</span>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className="text-slate transition-transform duration-150 group-open:rotate-180"
            />
          </summary>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 list-none m-0 p-0 mt-3">
            {notEnoughData.map((c) => (
              <li key={c.concept_id} className="text-sm text-slate py-0.5">
                {c.name}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
