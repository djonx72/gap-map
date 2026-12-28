import MathPreview, { MathHelp } from '../math/MathPreview.jsx'
/**
 * EditQuestionModal — modal form for editing a question, reusing the creation fields.
 * For used/live questions (flagged on the question or detected via 409), locks type,
 * options, correct answer, and concept as read-only with a "Duplicate instead" action.
 */
import { useState, useEffect, useMemo } from 'react'
import Modal from '../common/Modal.jsx'
import Button from '../common/Button.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import SegmentedControl from '../common/SegmentedControl.jsx'
import FormField from '../auth/FormField.jsx'
import { getConcepts } from '../../services/conceptApi.js'

const TYPE_OPTIONS = [
  { id: 'mcq', label: 'MCQ' },
  { id: 'short', label: 'Short Answer' },
  { id: 'long', label: 'Long Answer' },
  { id: 'math', label: 'Math Workings' },
]

const DIFF_OPTIONS = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
]

const OPTION_KEYS = ['A', 'B', 'C', 'D']

const TEXTAREA_CLASSES =
  'w-full px-3.5 py-2.5 text-sm rounded-lg border border-border-input bg-white text-charcoal transition-colors duration-150 outline-none focus:border-amber disabled:bg-paper disabled:text-slate disabled:cursor-not-allowed resize-y'

function initMcqOptions(question) {
  if (question?.type === 'mcq' && Array.isArray(question.options)) {
    return {
      A: question.options[0] ?? '',
      B: question.options[1] ?? '',
      C: question.options[2] ?? '',
      D: question.options[3] ?? '',
    }
  }
  return { A: '', B: '', C: '', D: '' }
}

function initCorrectOptionKey(question) {
  if (question?.type === 'mcq' && Array.isArray(question.options)) {
    const idx = question.options.findIndex((opt) => opt === question.correct_answer)
    if (idx >= 0 && idx < 4) return OPTION_KEYS[idx]
  }
  return 'A'
}

export default function EditQuestionModal({
  open,
  question,
  classSubject,
  classLevel,
  onSave,
  onDuplicateInstead,
  onClose,
}) {
  const [type, setType] = useState('short')
  const [difficulty, setDifficulty] = useState('medium')
  const [topic, setTopic] = useState('')
  const [conceptId, setConceptId] = useState('')
  const [concepts, setConcepts] = useState([])
  const [content, setContent] = useState('')
  const [mcqOptions, setMcqOptions] = useState({ A: '', B: '', C: '', D: '' })
  const [correctAnswerKey, setCorrectAnswerKey] = useState('A')
  const [expectedAnswer, setExpectedAnswer] = useState('')
  const [explanation, setExplanation] = useState('')

  const [locked, setLocked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (open && question) {
      setType(question.type || 'short')
      setDifficulty(question.difficulty || 'medium')
      setTopic(question.topic || '')
      setConceptId(question.concept_id || '')
      setContent(question.content || '')
      setMcqOptions(initMcqOptions(question))
      setCorrectAnswerKey(initCorrectOptionKey(question))
      setExpectedAnswer(question.type === 'mcq' ? '' : (question.correct_answer || ''))
      setExplanation(question.explanation || '')
      setLocked(Boolean(question.is_locked || question.is_live || question.has_submissions))
      setError(null)
    }
  }, [open, question])

  useEffect(() => {
    if (!open || !classSubject) {
      setConcepts([])
      return undefined
    }
    let cancelled = false
    getConcepts({ subject: classSubject, class_level: classLevel })
      .then((res) => {
        if (!cancelled) {
          setConcepts(Array.isArray(res?.concepts) ? res.concepts : [])
        }
      })
      .catch(() => {
        if (!cancelled) setConcepts([])
      })
    return () => {
      cancelled = true
    }
  }, [open, classSubject, classLevel])

  const groupedConcepts = useMemo(() => {
    if (!concepts.length) return { groups: [], ungrouped: [] }
    const parents = concepts
      .filter((c) => !c.parent_id)
      .sort((a, b) => a.name.localeCompare(b.name))
    const childrenByParent = new Map()
    const parentIds = new Set(parents.map((p) => p.id))
    const ungrouped = []

    for (const c of concepts) {
      if (!c.parent_id) continue
      if (parentIds.has(c.parent_id)) {
        if (!childrenByParent.has(c.parent_id)) childrenByParent.set(c.parent_id, [])
        childrenByParent.get(c.parent_id).push(c)
      } else {
        ungrouped.push(c)
      }
    }

    const groups = parents.map((p) => ({
      parent: p,
      children: (childrenByParent.get(p.id) || []).sort((a, b) => a.name.localeCompare(b.name)),
    }))
    ungrouped.sort((a, b) => a.name.localeCompare(b.name))
    return { groups, ungrouped }
  }, [concepts])

  const busy = saving || duplicating

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    if (!topic.trim()) return setError('Topic is required.')
    if (!content.trim()) return setError('Question content is required.')

    const patch = {
      topic: topic.trim(),
      difficulty,
      content: content.trim(),
      explanation: explanation.trim() || null,
    }

    if (!locked) {
      if (type === 'mcq') {
        const opts = OPTION_KEYS.map((k) => mcqOptions[k].trim())
        if (opts.some((o) => !o)) {
          return setError('All 4 MCQ options must be provided.')
        }
        patch.type = 'mcq'
        patch.options = opts
        patch.correct_answer = mcqOptions[correctAnswerKey].trim()
      } else {
        if (!expectedAnswer.trim()) {
          return setError('Expected answer / model solution is required.')
        }
        patch.type = type
        patch.options = null
        patch.correct_answer = expectedAnswer.trim()
      }
      patch.concept_id = conceptId || null
    }

    setSaving(true)
    try {
      await onSave(question.id, patch)
      onClose()
    } catch (err) {
      if (err?.status === 409) {
        // Question is used or live — lock structural fields and restore their original values
        setLocked(true)
        setType(question.type || 'short')
        setConceptId(question.concept_id || '')
        setMcqOptions(initMcqOptions(question))
        setCorrectAnswerKey(initCorrectOptionKey(question))
        setExpectedAnswer(question.type === 'mcq' ? '' : (question.correct_answer || ''))
        setError(null)
      } else {
        setError(err?.message || 'Could not update the question right now.')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicateInstead = async () => {
    if (!question || !onDuplicateInstead || busy) return
    setDuplicating(true)
    setError(null)
    try {
      await onDuplicateInstead(question)
      onClose()
    } catch (err) {
      setError(err?.message || 'Could not duplicate the question right now.')
    } finally {
      setDuplicating(false)
    }
  }

  return (
    <Modal
      open={open}
      title="Edit question"
      onClose={onClose}
      disableClose={busy}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {locked && (
          <div className="rounded-xl border border-border bg-paper px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-slate flex-1 min-w-0">
              Used in a published quiz or already answered. Duplicate this question to change them.
            </p>
            {onDuplicateInstead && (
              <Button
                variant="secondary"
                loading={duplicating}
                disabled={saving}
                onClick={handleDuplicateInstead}
                className="py-1.5 px-3 text-xs shrink-0"
              >
                Duplicate instead
              </Button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-charcoal">Question type</span>
          <SegmentedControl
            options={TYPE_OPTIONS}
            value={type}
            onChange={setType}
            ariaLabel="Question type"
            disabled={busy || locked}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-charcoal">Difficulty</span>
          <SegmentedControl
            options={DIFF_OPTIONS}
            value={difficulty}
            onChange={setDifficulty}
            ariaLabel="Difficulty"
            disabled={busy}
          />
        </div>

        <FormField
          id="edit-question-topic"
          label="Topic"
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          required
          disabled={busy}
        />

        {concepts.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-question-concept" className="text-xs font-medium text-charcoal">
              Concept (optional)
            </label>
            <select
              id="edit-question-concept"
              value={conceptId}
              onChange={(e) => setConceptId(e.target.value)}
              disabled={busy || locked}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-border-input bg-white text-charcoal outline-none focus:border-amber disabled:bg-paper disabled:text-slate disabled:cursor-not-allowed"
            >
              <option value="">Not sure, let the AI work it out</option>
              {groupedConcepts.groups.map(({ parent, children }) => (
                <optgroup key={parent.id} label={parent.name}>
                  <option value={parent.id}>{parent.name} (General)</option>
                  {children.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.name}
                    </option>
                  ))}
                </optgroup>
              ))}
              {groupedConcepts.ungrouped.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="edit-question-content" className="text-xs font-medium text-charcoal">
            Question prompt
          </label>
          <textarea
            id="edit-question-content"
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
            disabled={busy}
            className={TEXTAREA_CLASSES}
          />
          <MathPreview value={content} />
          <MathHelp />
        </div>

        {type === 'mcq' ? (
          <div className="flex flex-col gap-3">
            <span className="text-xs font-medium text-charcoal">Options &amp; correct answer</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OPTION_KEYS.map((key) => (
                <div key={key}>
                  <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="edit-mcq-correct"
                    aria-label={`Mark option ${key} as correct`}
                    checked={correctAnswerKey === key}
                    onChange={() => setCorrectAnswerKey(key)}
                    disabled={busy || locked}
                    className="accent-ink cursor-pointer disabled:cursor-not-allowed"
                  />
                  <input
                    type="text"
                    aria-label={`Option ${key}`}
                    value={mcqOptions[key]}
                    onChange={(e) =>
                      setMcqOptions((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    placeholder={`Option ${key}`}
                    disabled={busy || locked}
                    readOnly={locked}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border-input bg-white text-charcoal outline-none focus:border-amber disabled:bg-paper disabled:text-slate disabled:cursor-not-allowed"
                  />
                  </div>
                  <MathPreview value={mcqOptions[key]} />
                </div>
              ))}
            </div>
            <MathPreview value={mcqOptions[correctAnswerKey]} />
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-question-answer" className="text-xs font-medium text-charcoal">
              Correct answer
            </label>
            <textarea
              id="edit-question-answer"
              rows={2}
              value={expectedAnswer}
              onChange={(e) => setExpectedAnswer(e.target.value)}
              required
              disabled={busy || locked}
              readOnly={locked}
              className={TEXTAREA_CLASSES}
            />
            <MathPreview value={expectedAnswer} />
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="edit-question-explanation" className="text-xs font-medium text-charcoal">
            Explanation (optional)
          </label>
          <textarea
            id="edit-question-explanation"
            rows={2}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            disabled={busy}
            className={TEXTAREA_CLASSES}
          />
        </div>

        {error && <ErrorBanner>{error}</ErrorBanner>}

        <div className="flex items-center justify-end gap-3 pt-1">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={busy}
            className="py-2 px-4 text-xs"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            loading={saving}
            disabled={duplicating}
            className="py-2 px-4 text-xs"
          >
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  )
}
