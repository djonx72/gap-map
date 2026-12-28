import { useCallback, useEffect, useState } from 'react'
import Button from '../common/Button.jsx'
import EmptyState from '../dashboard/EmptyState.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import { getConceptSuggestions, reviewConceptSuggestion } from '../../services/insightsApi.js'

export default function ConceptSuggestionReviewPanel({ classId }) {
  const [suggestions, setSuggestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [busyKey, setBusyKey] = useState(null)
  const [names, setNames] = useState({})
  const [targets, setTargets] = useState({})
  const [tagQuestions, setTagQuestions] = useState({})

  const loadSuggestions = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const result = await getConceptSuggestions({ classId })
      setSuggestions(Array.isArray(result?.suggestions) ? result.suggestions : [])
    } catch (err) {
      setLoadError(err?.message || 'Could not load concept suggestions.')
    } finally {
      setLoading(false)
    }
  }, [classId])

  useEffect(() => {
    void loadSuggestions()
  }, [loadSuggestions])

  const review = async (suggestion, action) => {
    setBusyKey(suggestion.key)
    setActionError(null)
    try {
      await reviewConceptSuggestion({
        classId,
        suggestion: suggestion.suggested_concept,
        action,
        ...(action === 'approve' && names[suggestion.key]?.trim()
          ? { name: names[suggestion.key].trim() }
          : {}),
        ...(action === 'merge' ? { concept_id: targets[suggestion.key] } : {}),
        tag_questions: tagQuestions[suggestion.key] === true,
      })
      setSuggestions((current) => current.filter((item) => item.key !== suggestion.key))
    } catch (err) {
      setActionError(err?.message || 'Could not save this concept review.')
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <section
      aria-label="Review AI concept suggestions"
      className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4"
    >
      <div>
        <h2 className="font-display text-lg font-medium text-ink">AI concept suggestions</h2>
        <p className="text-sm text-slate mt-1">
          Review labels suggested from incorrect answers. Nothing is added to the class concept map until you approve or merge it.
        </p>
      </div>

      {actionError && <ErrorBanner>{actionError}</ErrorBanner>}
      {loading ? (
        <div className="flex flex-col gap-3" aria-label="Loading concept suggestions">
          <SkeletonBlock height="88px" radius="0.75rem" />
          <SkeletonBlock height="88px" radius="0.75rem" />
        </div>
      ) : loadError ? (
        <div className="flex flex-col items-start gap-3">
          <ErrorBanner>{loadError}</ErrorBanner>
          <Button type="button" variant="secondary" onClick={() => void loadSuggestions()}>Try again</Button>
        </div>
      ) : suggestions.length === 0 ? (
        <EmptyState
          heading="No concept suggestions to review"
          body="Suggestions from incorrect answers will appear here for your review."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {suggestions.map((suggestion) => (
            <article key={suggestion.key} className="rounded-xl border border-border-subtle p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-medium text-charcoal">{suggestion.suggested_concept}</h3>
                <span className="text-xs text-slate">{suggestion.count} incorrect {suggestion.count === 1 ? 'answer' : 'answers'}</span>
              </div>
              {suggestion.examples?.length > 0 && (
                <ul className="list-none m-0 p-0 flex flex-col gap-2">
                  {suggestion.examples.map((example) => (
                    <li key={example.question_id} className="text-sm text-slate">
                      <span className="font-medium text-charcoal">{example.topic}: </span>{example.content}
                    </li>
                  ))}
                </ul>
              )}
              <label className="flex items-center gap-2 text-xs text-charcoal">
                <input
                  type="checkbox"
                  checked={tagQuestions[suggestion.key] === true}
                  onChange={(event) => setTagQuestions((current) => ({ ...current, [suggestion.key]: event.target.checked }))}
                />
                Also tag these questions so correct answers count toward the concept
              </label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                  <label htmlFor={`approve-name-${suggestion.key}`} className="text-xs font-medium text-slate">Approved concept name (optional)</label>
                  <input
                    id={`approve-name-${suggestion.key}`}
                    value={names[suggestion.key] ?? ''}
                    onChange={(event) => setNames((current) => ({ ...current, [suggestion.key]: event.target.value }))}
                    maxLength={120}
                    placeholder={suggestion.suggested_concept}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-input bg-surface text-charcoal outline-none focus:border-amber"
                  />
                  <Button type="button" loading={busyKey === suggestion.key} disabled={Boolean(busyKey)} onClick={() => void review(suggestion, 'approve')}>
                    Approve as concept
                  </Button>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor={`merge-target-${suggestion.key}`} className="text-xs font-medium text-slate">Merge into existing concept</label>
                  <select
                    id={`merge-target-${suggestion.key}`}
                    aria-label={`Merge ${suggestion.suggested_concept} into concept`}
                    value={targets[suggestion.key] ?? ''}
                    onChange={(event) => setTargets((current) => ({ ...current, [suggestion.key]: event.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-input bg-surface text-charcoal outline-none focus:border-amber"
                  >
                    <option value="">Choose a concept</option>
                    {(suggestion.merge_targets || []).map((target) => (
                      <option key={target.id} value={target.id}>{target.name}</option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="secondary"
                    loading={busyKey === suggestion.key}
                    disabled={!targets[suggestion.key] || Boolean(busyKey)}
                    onClick={() => void review(suggestion, 'merge')}
                  >
                    Merge suggestion
                  </Button>
                </div>
              </div>
              <div className="flex justify-end border-t border-border-subtle pt-3">
                <Button type="button" variant="ghost" disabled={Boolean(busyKey)} onClick={() => void review(suggestion, 'dismiss')}>
                  Dismiss suggestion
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
