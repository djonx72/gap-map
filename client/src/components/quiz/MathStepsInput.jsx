/**
 * MathStepsInput — numbered step-by-step plain-text input for Math Workings questions (PRD F3).
 *
 * Serializes steps as newline-separated plain text so it integrates seamlessly with
 * sessionStorage drafts, backend validation, and Gemini's line-by-line math diagnosis.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { tokenizeMath } from '../../lib/mathTokenize.js'
import MathPreview from '../math/MathPreview.jsx'

const MAX_STEPS = 20

function parseSteps(value) {
  if (!value) return ['']
  const lines = value.split('\n')
  return lines.length > 0 ? lines : ['']
}

export default function MathStepsInput({ value, onChange, maxChars = 2000 }) {
  const steps = parseSteps(value)
  const inputRefs = useRef([])
  const [activeStep, setActiveStep] = useState(0)
  const pendingCaret = useRef(null)

  useLayoutEffect(() => {
    if (!pendingCaret.current) return
    const { index, position } = pendingCaret.current
    pendingCaret.current = null
    const input = inputRefs.current[index]
    input?.focus()
    input?.setSelectionRange(position, position)
  }, [value])

  const insertMath = (snippet, caretOffset) => {
    const index = Math.min(activeStep, steps.length - 1)
    const input = inputRefs.current[index]
    if (!input) return
    const step = steps[index]
    const start = input.selectionStart ?? step.length
    const end = input.selectionEnd ?? start
    const inside = tokenizeMath(step).some(token => token.type === 'math' &&
      start >= token.start + token.openLength && end <= token.end - token.closeLength)
    const insertion = inside ? snippet : `$${snippet}$`
    if ((value || '').length - (end - start) + insertion.length > maxChars) return
    pendingCaret.current = { index, position: start + (inside ? 0 : 1) + caretOffset }
    handleStepChange(index, step.slice(0, start) + insertion + step.slice(end))
  }

  const emitSteps = (nextSteps) => {
    const joined = nextSteps.join('\n').slice(0, maxChars)
    onChange(joined)
  }

  const handleStepChange = (index, text) => {
    const clean = text.replace(/\r?\n/g, ' ')
    const next = [...steps]
    next[index] = clean
    emitSteps(next)
  }

  const handleAddStep = (focusIndex) => {
    if (steps.length >= MAX_STEPS) return
    const next = [...steps, '']
    emitSteps(next)
    const targetIdx = typeof focusIndex === 'number' ? focusIndex : next.length - 1
    setTimeout(() => inputRefs.current[targetIdx]?.focus(), 0)
  }

  const handleRemoveStep = (index) => {
    if (steps.length <= 1) return
    const next = steps.filter((_, i) => i !== index)
    emitSteps(next)
  }

  const handleKeyDown = (e, index) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (index < steps.length - 1) {
        inputRefs.current[index + 1]?.focus()
      } else {
        handleAddStep(index + 1)
      }
    }
  }

  const charCount = (value || '').length
  const showCounter = charCount > maxChars * 0.85

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-slate">
        Write each step on its own line — press Enter or click Add step for the next line.
      </p>

      <ol className="flex flex-col gap-2.5 list-none m-0 p-0">
        {steps.map((step, index) => (
          <li key={index} className="flex items-center gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate w-14 shrink-0 tabular-nums">
              Step {index + 1}
            </span>
            <input
              ref={el => { inputRefs.current[index] = el }}
              type="text"
              value={step}
              onFocus={() => setActiveStep(index)}
              onChange={e => handleStepChange(index, e.target.value)}
              onKeyDown={e => handleKeyDown(e, index)}
              placeholder={index === 0 ? 'e.g. 2x = 10 - 4' : 'Next step…'}
              aria-label={`Step ${index + 1}`}
              className="flex-1 px-3.5 py-2.5 bg-white border border-border text-charcoal text-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-ink"
            />
            {steps.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemoveStep(index)}
                aria-label={`Remove step ${index + 1}`}
                className="p-2 rounded-lg text-slate hover:text-brick hover:bg-brick-light/60 transition-colors cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Insert math">
        {[
          ['Fraction', '\\frac{}{}', 6],
          ['Square root', '\\sqrt{}', 6],
          ['Exponent', '^{}', 2],
        ].map(([label, snippet, offset]) => (
          <button key={label} type="button" onClick={() => insertMath(snippet, offset)}
            aria-label={`Insert ${label.toLowerCase()}`}
            className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-paper">
            {label}
          </button>
        ))}
      </div>
      <MathPreview value={value} />

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={() => handleAddStep()}
          disabled={steps.length >= MAX_STEPS || charCount >= maxChars}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink hover:text-amber transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={15} aria-hidden="true" />
          Add step
        </button>

        {showCounter && (
          <span className="text-xs text-slate tabular-nums">
            {charCount} / {maxChars}
          </span>
        )}
      </div>
    </div>
  )
}
