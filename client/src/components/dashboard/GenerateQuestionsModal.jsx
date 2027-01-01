import { useState, useEffect, useMemo, useCallback } from 'react'
import Dialog from '../feedback/Dialog.jsx'
import Button from '../common/Button.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import SkeletonBlock from '../common/SkeletonBlock.jsx'
import TypeBadge from './TypeBadge.jsx'
import DifficultyBadge from './DifficultyBadge.jsx'
import MathText from '../math/MathText.jsx'
import { useToast } from '../feedback/index.js'
import { getConcepts } from '../../services/conceptApi.js'
import { generateQuestions, saveQuestionBatch } from '../../services/questionApi.js'

const TYPE_OPTIONS = [
  { id: 'mcq', label: 'MCQ' },
  { id: 'short', label: 'Short answer' },
  { id: 'math', label: 'Math steps' },
  { id: 'long', label: 'Long answer' },
]

const CHECK_BADGE = {
  verified: {
    label: 'Verified',
    className: 'bg-sage-light text-sage-dark border border-sage-border',
  },
  mismatch: {
    label: 'Please check this one',
    className: 'bg-amber-light text-amber-dark border border-amber/40',
  },
  unverifiable: {
    label: "Couldn't verify",
    className: 'bg-muted-surface text-slate border border-border',
  },
}

function groupConceptsByParent(concepts) {
  const byId = new Map(concepts.map((c) => [c.id, c]))
  const groups = new Map()
  for (const c of concepts) {
    const parent = c.parent_id ? byId.get(c.parent_id) : null
    const groupLabel = parent ? parent.name : 'Concepts'
    if (!groups.has(groupLabel)) groups.set(groupLabel, [])
    groups.get(groupLabel).push(c)
  }
  return [...groups.entries()]
}

function DraftCard({
  draft,
  selected,
  onToggleSelect,
  onUpdate,
  onDiscard,
  onRegenerate,
  regenerating,
}) {
  const [editing, setEditing] = useState(false)
  const status = draft.check?.status ?? 'unverifiable'
  const badge = CHECK_BADGE[status] ?? CHECK_BADGE.unverifiable
  const isMismatch = status === 'mismatch'

  const handleOptionChange = (idx, nextVal) => {
    const prevOpts = Array.isArray(draft.options) ? draft.options : ['', '', '', '']
    const oldVal = prevOpts[idx]
    const nextOpts = prevOpts.map((o, i) => (i === idx ? nextVal : o))
    const nextAnswer = draft.correct_answer === oldVal ? nextVal : draft.correct_answer
    onUpdate({ options: nextOpts, correct_answer: nextAnswer })
  }

  return (
    <div className="p-4 rounded-xl border border-border bg-paper flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="checkbox"
            aria-label={`Select draft: ${draft.content.slice(0, 40)}`}
            checked={selected}
            onChange={(e) => onToggleSelect(e.target.checked)}
            className="h-4 w-4 rounded border-border-input accent-ink cursor-pointer"
          />
          <TypeBadge type={draft.type} />
          <DifficultyBadge level={draft.difficulty} />
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.className}`}>
            {badge.label}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="font-medium text-slate hover:text-ink underline-offset-4 hover:underline cursor-pointer bg-transparent border-0 p-0"
          >
            {editing ? 'Done' : 'Edit'}
          </button>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={regenerating}
            className="font-medium text-slate hover:text-ink underline-offset-4 hover:underline cursor-pointer disabled:opacity-50 bg-transparent border-0 p-0"
          >
            {regenerating ? 'Regenerating…' : 'Regenerate this one'}
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="font-medium text-slate hover:text-brick underline-offset-4 hover:underline cursor-pointer bg-transparent border-0 p-0"
          >
            Discard
          </button>
        </div>
      </div>

      {isMismatch && (
        <div className="rounded-lg border border-amber/40 bg-amber-light px-3 py-2 text-xs text-amber-dark">
          Independent check disagreed with this answer. Please check before selecting.
          {draft.check?.note ? ` (${draft.check.note})` : ''}
        </div>
      )}

      {draft.rationale && (
        <p className="text-xs text-slate"><span className="font-semibold">Why it fits: </span>{draft.rationale}</p>
      )}

      {editing ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-charcoal">Question</label>
            <textarea
              value={draft.content}
              onChange={(e) => onUpdate({ content: e.target.value })}
              rows={3}
              aria-label="Edit draft content"
              className="w-full px-3 py-2 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
            />
          </div>

          {draft.type === 'mcq' && Array.isArray(draft.options) && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-charcoal">Options</span>
              {draft.options.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  aria-label={`Edit option ${idx + 1}`}
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                />
              ))}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-charcoal">Correct answer</label>
            <input
              type="text"
              aria-label="Edit correct answer"
              value={draft.correct_answer}
              onChange={(e) => onUpdate({ correct_answer: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink leading-relaxed">
            <MathText>{draft.content}</MathText>
          </p>

          {draft.type === 'mcq' && Array.isArray(draft.options) && (
            <ul className="flex flex-col gap-1 list-none m-0 p-0">
              {draft.options.map((opt, idx) => {
                const isKey = opt === draft.correct_answer
                return (
                  <li
                    key={idx}
                    className={`text-xs pl-2.5 border-l-2 ${
                      isKey ? 'border-sage font-semibold text-charcoal' : 'border-transparent text-slate'
                    }`}
                  >
                    <MathText>{opt}</MathText>
                  </li>
                )
              })}
            </ul>
          )}

          {draft.type !== 'mcq' && (
            <p className="text-xs text-charcoal">
              <span className="font-semibold text-slate">Answer: </span>
              <MathText>{draft.correct_answer}</MathText>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default function GenerateQuestionsModal({
  open,
  onClose,
  classId,
  classSubject,
  classLevel,
  draftQuizzes = [],
  onSaved,
}) {
  const { toast } = useToast()

  const [concepts, setConcepts] = useState([])
  const [conceptsLoading, setConceptsLoading] = useState(false)
  const [conceptId, setConceptId] = useState('')
  const [difficulty, setDifficulty] = useState('medium')
  const [count, setCount] = useState(5)
  const [types, setTypes] = useState(['mcq', 'short'])
  const [notes, setNotes] = useState('')
  const [targetQuizId, setTargetQuizId] = useState('')

  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [regeneratingId, setRegeneratingId] = useState(null)
  const [error, setError] = useState(null)
  const [errorStatus, setErrorStatus] = useState(null)
  const [drafts, setDrafts] = useState([])
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [droppedCount, setDroppedCount] = useState(0)

  useEffect(() => {
    if (!open || !classSubject) return undefined
    let cancelled = false
    setConceptsLoading(true)
    getConcepts({ subject: classSubject, class_level: classLevel || undefined })
      .then((res) => {
        if (cancelled) return
        const list = Array.isArray(res?.concepts) ? res.concepts : []
        setConcepts(list)
        if (list.length > 0) {
          setConceptId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0].id))
        } else {
          setConceptId('')
        }
      })
      .catch(() => {
        if (!cancelled) setConcepts([])
      })
      .finally(() => {
        if (!cancelled) setConceptsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, classSubject, classLevel])

  const conceptGroups = useMemo(() => groupConceptsByParent(concepts), [concepts])
  const selectedConceptName = useMemo(
    () => concepts.find((c) => c.id === conceptId)?.name ?? classSubject ?? 'General',
    [concepts, conceptId, classSubject]
  )

  const toggleType = (typeId) => {
    setTypes((prev) =>
      prev.includes(typeId) ? prev.filter((t) => t !== typeId) : [...prev, typeId]
    )
  }

  const handleGenerate = useCallback(async () => {
    setError(null)
    setErrorStatus(null)

    if (!conceptId) {
      setError('Select a concept before generating questions.')
      return
    }
    if (types.length === 0) {
      setError('Choose at least one question type.')
      return
    }
    const parsedCount = Math.min(10, Math.max(1, Math.round(Number(count) || 1)))

    setGenerating(true)
    try {
      const result = await generateQuestions({
        class_id: classId,
        concept_id: conceptId,
        difficulty,
        count: parsedCount,
        types,
        notes: notes.trim() || undefined,
      })
      const nextDrafts = Array.isArray(result?.drafts) ? result.drafts : []
      setDrafts(nextDrafts)
      setDroppedCount(Number(result?.dropped) || 0)
      // Mismatch cards start unselected
      setSelectedIds(
        new Set(
          nextDrafts
            .filter((d) => d.check?.status !== 'mismatch')
            .map((d) => d.draft_id)
        )
      )
    } catch (err) {
      setErrorStatus(err?.status ?? null)
      setError(err?.message || 'Could not generate questions right now.')
    } finally {
      setGenerating(false)
    }
  }, [classId, conceptId, difficulty, count, types, notes])

  const handleRegenerateOne = async (draft) => {
    setRegeneratingId(draft.draft_id)
    setError(null)
    setErrorStatus(null)
    try {
      const avoid = drafts.map((d) => d.content).filter(Boolean)
      const result = await generateQuestions({
        class_id: classId,
        concept_id: draft.concept_id || conceptId,
        difficulty: draft.difficulty || difficulty,
        count: 1,
        types: [draft.type],
        notes: notes.trim() || undefined,
        avoid,
      })
      const replacement = Array.isArray(result?.drafts) && result.drafts[0] ? result.drafts[0] : null
      if (!replacement) {
        setError('Could not generate a replacement draft. Try again.')
        return
      }
      setDrafts((prev) => prev.map((d) => (d.draft_id === draft.draft_id ? replacement : d)))
      setSelectedIds((prev) => {
        const next = new Set(prev)
        next.delete(draft.draft_id)
        if (replacement.check?.status !== 'mismatch') {
          next.add(replacement.draft_id)
        }
        return next
      })
    } catch (err) {
      setErrorStatus(err?.status ?? null)
      setError(err?.message || 'Could not regenerate this draft right now.')
    } finally {
      setRegeneratingId(null)
    }
  }

  const handleSaveSelected = async () => {
    const toSave = drafts.filter((d) => selectedIds.has(d.draft_id))
    if (toSave.length === 0) {
      setError('Select at least one draft to save.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await saveQuestionBatch({
        class_id: classId,
        quiz_id: targetQuizId || undefined,
        questions: toSave.map((d) => ({
          topic: selectedConceptName,
          type: d.type,
          difficulty: d.difficulty,
          content: d.content,
          options: d.type === 'mcq' ? d.options : null,
          correct_answer: d.correct_answer,
          explanation: d.explanation ?? null,
          rationale: d.rationale ?? '',
          concept_id: d.concept_id || conceptId,
          check_status: d.check?.status ?? 'unverifiable',
        })),
      })
      toast.success(
        `Saved ${toSave.length} ${toSave.length === 1 ? 'question' : 'questions'}`,
        result?.quiz_error ? { description: result.quiz_error } : undefined
      )
      setDrafts([])
      setSelectedIds(new Set())
      setDroppedCount(0)
      onSaved?.()
      onClose?.()
    } catch (err) {
      setErrorStatus(err?.status ?? null)
      setError(err?.message || 'Could not save the selected questions right now.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      title="Generate with AI"
      onClose={onClose}
      variant="sheet"
      showCloseButton
      disableClose={saving}
    >
      <div className="rounded-xl border border-amber/40 bg-amber-light px-4 py-2.5 text-xs font-medium text-amber-dark">
        AI-written answers must be checked before you use them.
      </div>

      <div className="flex flex-col gap-4">
        {concepts.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ai-gen-concept" className="text-xs font-medium text-charcoal">
              Concept
            </label>
            <select
              id="ai-gen-concept"
              value={conceptId}
              onChange={(e) => setConceptId(e.target.value)}
              disabled={conceptsLoading || generating}
              className="w-full px-3 py-2 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
            >
              {conceptGroups.map(([groupName, items]) => (
                <optgroup key={groupName} label={groupName}>
                  {items.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ai-gen-difficulty" className="text-xs font-medium text-charcoal">
              Difficulty
            </label>
            <select
              id="ai-gen-difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              disabled={generating}
              className="w-full px-3 py-2 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ai-gen-count" className="text-xs font-medium text-charcoal">
              Count (1–10)
            </label>
            <input
              id="ai-gen-count"
              type="number"
              min={1}
              max={10}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              disabled={generating}
              className="w-full px-3 py-2 rounded-lg border border-border-input bg-white text-sm text-charcoal tabular-nums focus:outline-none focus:ring-2 focus:ring-ink"
            />
          </div>
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-xs font-medium text-charcoal mb-1">Question types</legend>
          <div className="flex flex-wrap gap-3">
            {TYPE_OPTIONS.map((t) => (
              <label key={t.id} className="inline-flex items-center gap-1.5 text-xs text-charcoal cursor-pointer">
                <input
                  type="checkbox"
                  checked={types.includes(t.id)}
                  onChange={() => toggleType(t.id)}
                  disabled={generating}
                  className="h-4 w-4 accent-ink"
                />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="ai-gen-notes" className="text-xs font-medium text-charcoal">
            Notes (optional)
          </label>
          <textarea
            id="ai-gen-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, 1000))}
            rows={2}
            disabled={generating}
            placeholder="e.g. Use small whole numbers and local examples"
            className="w-full px-3 py-2 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
          />
          <p className="text-xs text-slate">Notes are treated as plain text.</p>
        </div>

        <div>
          <Button onClick={handleGenerate} loading={generating} disabled={generating || saving}>
            {generating ? 'Drafting questions…' : 'Generate drafts'}
          </Button>
        </div>
      </div>

      {error && (
        <ErrorBanner className="flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          {errorStatus === 503 && (
            <button
              type="button"
              onClick={handleGenerate}
              className="text-xs font-semibold underline underline-offset-2 cursor-pointer text-brick bg-transparent border-0 p-0"
            >
              Retry
            </button>
          )}
        </ErrorBanner>
      )}

      {generating && (
        <div className="flex flex-col gap-3" aria-busy="true">
          <p className="text-sm font-medium text-slate">Drafting questions…</p>
          <SkeletonBlock index={0} height="88px" radius="0.75rem" />
          <SkeletonBlock index={1} height="88px" radius="0.75rem" />
        </div>
      )}

      {!generating && drafts.length > 0 && (
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          {drafts.length < Math.min(10, Math.max(1, Number(count) || 1)) && (
            <div className="rounded-lg border border-amber/40 bg-amber-light px-3 py-2 text-xs text-amber-dark">
              Only {drafts.length} of {Math.min(10, Math.max(1, Number(count) || 1))} requested drafts passed validation. You can save these or generate again for a full set.
            </div>
          )}
          {droppedCount > 0 && (
            <p className="text-xs text-slate tabular-nums">
              {droppedCount} {droppedCount === 1 ? 'draft was' : 'drafts were'} dropped automatically during validation.
            </p>
          )}

          <div className="flex flex-col gap-3">
            {drafts.map((draft) => (
              <DraftCard
                key={draft.draft_id}
                draft={draft}
                selected={selectedIds.has(draft.draft_id)}
                regenerating={regeneratingId === draft.draft_id}
                onToggleSelect={(checked) =>
                  setSelectedIds((prev) => {
                    const next = new Set(prev)
                    if (checked) next.add(draft.draft_id)
                    else next.delete(draft.draft_id)
                    return next
                  })
                }
                onUpdate={(patch) =>
                  setDrafts((prev) =>
                    prev.map((d) => (d.draft_id === draft.draft_id ? { ...d, ...patch } : d))
                  )
                }
                onDiscard={() => {
                  setDrafts((prev) => prev.filter((d) => d.draft_id !== draft.draft_id))
                  setSelectedIds((prev) => {
                    const next = new Set(prev)
                    next.delete(draft.draft_id)
                    return next
                  })
                }}
                onRegenerate={() => handleRegenerateOne(draft)}
              />
            ))}
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-4">
            {draftQuizzes.length > 0 && (
              <div className="flex flex-col gap-1">
                <label htmlFor="ai-gen-target-quiz" className="text-xs font-medium text-charcoal">
                  Add to quiz (optional)
                </label>
                <select
                  id="ai-gen-target-quiz"
                  value={targetQuizId}
                  onChange={(e) => setTargetQuizId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border-input bg-white text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ink"
                >
                  <option value="">Class question bank only</option>
                  {draftQuizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate tabular-nums">
                {selectedIds.size} selected
              </span>
              <Button
                onClick={handleSaveSelected}
                loading={saving}
                disabled={saving || selectedIds.size === 0}
              >
                Save selected
              </Button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}
