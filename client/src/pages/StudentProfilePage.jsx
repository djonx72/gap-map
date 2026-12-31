import { useCallback, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, ChevronDown } from 'lucide-react'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import GrowBar from '../components/insights/GrowBar.jsx'
import LineChart from '../components/charts/LineChart.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useDelayedLoading } from '../components/feedback/index.js'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getMyProfile } from '../services/profileApi.js'
import { getMyTrajectory } from '../services/trajectoryApi.js'

const LEVEL_META = {
  strong: { label: 'Strong', barClass: 'bg-sage' },
  developing: { label: 'Getting there', barClass: 'bg-amber' },
  gap: { label: 'Worth working on', barClass: 'bg-brick' },
  not_enough_data: { label: 'Not enough data yet', barClass: 'bg-slate/30' },
}

function formatMayStemFrom(concept) {
  const stems = Array.isArray(concept?.may_stem_from) ? concept.may_stem_from : []
  if (stems.length === 0) return null
  const names = stems.slice(0, 2).map((s) => s.name).filter(Boolean)
  if (names.length === 0) return null
  const joined = names.length === 1 ? names[0] : `${names[0]} and ${names[1]}`
  return `Your trouble with ${concept.name} may come from ${joined}.`
}

function ConceptRow({ concept, showPractice = false, selected = false, onSelect, trajectory = null }) {
  const meta = LEVEL_META[concept.level] ?? LEVEL_META.not_enough_data
  const hasScore = concept.level !== 'not_enough_data' && concept.score !== null && concept.score !== undefined
  const pct = hasScore ? Math.round(Number(concept.score) * 100) : 0
  const stemNote = concept.level === 'gap' ? formatMayStemFrom(concept) : null
  const isClosed = trajectory?.outcome?.outcome === 'closed'

  return (
    <div className="py-4 first:pt-0 last:pb-0 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onSelect}
          className="text-left text-sm font-medium text-ink hover:underline underline-offset-4 cursor-pointer bg-transparent border-0 p-0"
        >
          {concept.name}
        </button>
        <span className="text-xs font-medium text-slate tabular-nums">
          {hasScore ? `${meta.label} · ${pct}% from ${concept.answers ?? 0} answers` : meta.label}
        </span>
      </div>

      {hasScore && (
        <GrowBar
          ratio={pct / 100}
          fillClass={meta.barClass}
          heightClass="h-1.5"
        />
      )}

      {stemNote && (
        <p className="text-xs text-slate leading-relaxed">{stemNote}</p>
      )}

      {showPractice && (
        <div>
          <Link
            to={`/practice?conceptId=${encodeURIComponent(concept.concept_id)}`}
            className="text-xs font-medium text-amber-dark hover:underline underline-offset-4"
          >
            Practise this
          </Link>
        </div>
      )}

      {selected && (
        <div className="pt-2 flex flex-col gap-2">
          {isClosed && (
            <p className="text-xs font-medium text-sage-dark">
              You closed this gap.
            </p>
          )}
          <LineChart
            points={trajectory?.series ?? []}
            title={`${concept.name} progress`}
          />
        </div>
      )}
    </div>
  )
}

export default function StudentProfilePage() {
  useDocumentTitle('Your profile')

  const loadProfile = useCallback(() => getMyProfile(), [])
  const { data, loading, error, reload } = useAsync(loadProfile)
  const showSkeleton = useDelayedLoading(loading)

  const [gapsClosed, setGapsClosed] = useState(0)
  const [selectedConceptId, setSelectedConceptId] = useState(null)
  const [selectedTrajectory, setSelectedTrajectory] = useState(null)

  useEffect(() => {
    let cancelled = false
    Promise.resolve()
      .then(() => getMyTrajectory())
      .then((res) => {
        if (!cancelled && typeof res?.summary?.gaps_closed === 'number') {
          setGapsClosed(res.summary.gaps_closed)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const handleSelectConcept = async (conceptId) => {
    if (selectedConceptId === conceptId) {
      setSelectedConceptId(null)
      return
    }
    setSelectedConceptId(conceptId)
    setSelectedTrajectory(null)
    try {
      const res = await getMyTrajectory({ conceptId })
      const entry = Array.isArray(res?.concepts) ? res.concepts.find((c) => c.concept_id === conceptId) : null
      setSelectedTrajectory(entry || null)
    } catch {
      setSelectedTrajectory(null)
    }
  }

  const bySubject = data?.by_subject && typeof data.by_subject === 'object' ? data.by_subject : {}
  const subjectNames = Object.keys(bySubject).sort((a, b) => a.localeCompare(b))
  const notEnoughData = Array.isArray(data?.not_enough_data) ? data.not_enough_data : []
  const hasAnyEvidence = subjectNames.some((s) => (bySubject[s] ?? []).length > 0)

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-10 md:py-14 flex flex-col gap-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <BackLink to="/student-dashboard" className="mb-5">
              Back to dashboard
            </BackLink>
            <h1 className="font-display text-3xl md:text-4xl font-semibold text-ink">
              Your learning profile
            </h1>
            <p className="text-sm text-slate mt-1.5 max-w-2xl">
              See what you already know well and what is worth practising next, based on your quizzes. Select a concept to see your progress chart.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface px-4 py-3 text-center">
            <p className="text-2xl font-display font-semibold text-ink tabular-nums">
              {gapsClosed}
            </p>
            <p className="text-xs text-slate">Gaps you&apos;ve closed</p>
          </div>
        </div>

        {error ? (
          <div className="flex flex-col items-start gap-3">
            <ErrorBanner>{error}</ErrorBanner>
            <button
              type="button"
              onClick={reload}
              className="press flex items-center gap-1.5 text-sm font-medium text-amber hover:text-amber-hover transition-colors cursor-pointer bg-transparent border-0 p-0"
            >
              <RefreshCw size={14} aria-hidden="true" /> Try again
            </button>
          </div>
        ) : showSkeleton ? (
          <div className="flex flex-col gap-5" aria-busy="true">
            <SkeletonBlock index={0} height="140px" radius="1rem" />
            <SkeletonBlock index={1} height="140px" radius="1rem" />
          </div>
        ) : loading ? null : !hasAnyEvidence ? (
          <EmptyState
            heading="Take a quiz and your profile will start to fill in"
            body="Once you answer enough questions on a topic, you'll see your strengths and what to practise next right here."
          />
        ) : (
          <div className="flex flex-col gap-8">
            {subjectNames.map((subject, sIdx) => {
              const concepts = Array.isArray(bySubject[subject]) ? bySubject[subject] : []
              const strong = concepts.filter((c) => c.level === 'strong')
              const gaps = concepts.filter((c) => c.level === 'gap')
              const developing = concepts.filter((c) => c.level === 'developing')

              return (
                <Reveal key={subject} index={Math.min(sIdx, 8)}>
                  <section aria-label={subject} className="flex flex-col gap-5">
                    <h2 className="font-display text-2xl font-semibold text-ink">
                      {subject}
                    </h2>

                    {gaps.length > 0 && (
                      <div className="rounded-2xl border border-border bg-surface p-6">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-brick mb-4">
                          Worth working on
                        </h3>
                        <div className="flex flex-col divide-y divide-border-subtle">
                          {gaps.map((c) => (
                            <ConceptRow
                              key={c.concept_id}
                              concept={c}
                              showPractice
                              selected={selectedConceptId === c.concept_id}
                              onSelect={() => handleSelectConcept(c.concept_id)}
                              trajectory={selectedConceptId === c.concept_id ? selectedTrajectory : null}
                            />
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
                            <ConceptRow
                              key={c.concept_id}
                              concept={c}
                              selected={selectedConceptId === c.concept_id}
                              onSelect={() => handleSelectConcept(c.concept_id)}
                              trajectory={selectedConceptId === c.concept_id ? selectedTrajectory : null}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {strong.length > 0 && (
                      <div className="rounded-2xl border border-border bg-surface p-6">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-dark mb-4">
                          What you&apos;re good at
                        </h3>
                        <div className="flex flex-col divide-y divide-border-subtle">
                          {strong.map((c) => (
                            <ConceptRow
                              key={c.concept_id}
                              concept={c}
                              selected={selectedConceptId === c.concept_id}
                              onSelect={() => handleSelectConcept(c.concept_id)}
                              trajectory={selectedConceptId === c.concept_id ? selectedTrajectory : null}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                </Reveal>
              )
            })}
          </div>
        )}

        {!loading && !error && notEnoughData.length > 0 && (
          <details className="rounded-2xl border border-border bg-surface p-5 group">
            <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-sm font-medium text-charcoal">
              <span className="tabular-nums">
                Not enough data yet ({notEnoughData.length})
              </span>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className="text-slate transition-transform duration-150 group-open:rotate-180"
              />
            </summary>
            <p className="text-xs text-slate mt-2 mb-3">
              We need a few more answers on these before we can tell how you&apos;re doing.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 list-none m-0 p-0">
              {notEnoughData.map((c) => (
                <li key={c.concept_id} className="text-sm text-slate py-0.5">
                  {c.name}
                  {c.subject ? <span className="text-xs text-slate/70"> · {c.subject}</span> : null}
                </li>
              ))}
            </ul>
          </details>
        )}
      </main>
    </div>
  )
}
