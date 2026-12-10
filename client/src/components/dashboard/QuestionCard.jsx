/**
 * QuestionCard — a single question bank row.
 */
import { useState } from 'react'
import TypeBadge from './TypeBadge.jsx'
import DifficultyBadge from './DifficultyBadge.jsx'

export default function QuestionCard({ type, difficulty, topic, concept_name, contentPreview, correct_answer, options, explanation }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="p-5 rounded-xl border border-border bg-surface flex flex-col sm:flex-row sm:items-start gap-4">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-2">
          <TypeBadge type={type} />
          <DifficultyBadge level={difficulty} />
          <span className="text-sm font-medium ml-2 text-slate">
            {topic}
          </span>
        </div>
        <p className="text-sm leading-relaxed truncate text-charcoal">
          {contentPreview}
        </p>
        {concept_name && (
          <p className="mt-1 text-xs text-slate">
            {concept_name}
          </p>
        )}

        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(v => !v)}
          className="mt-3 text-xs font-medium text-slate hover:text-charcoal transition-colors duration-150 cursor-pointer bg-transparent border-0 p-0"
        >
          {expanded ? 'Hide answer' : 'Show answer'}
        </button>

        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
          aria-hidden={!expanded}
        >
          <div className="overflow-hidden">
            <div className="mt-4 pt-4 border-t border-border">
              {type === 'mcq' && Array.isArray(options) ? (
                <ul className="flex flex-col gap-2" role="list">
                  {options.map((option, i) => {
                    const label = ['A', 'B', 'C', 'D'][i]
                    const isCorrect = option === correct_answer
                    return (
                      <li
                        key={label}
                        className={`flex items-start gap-2.5 pl-3 py-0.5 text-sm rounded-sm border-l-[3px] ${
                          isCorrect
                            ? 'border-sage font-semibold text-charcoal'
                            : 'border-transparent font-normal text-slate'
                        }`}
                      >
                        <span
                          className={`shrink-0 text-xs font-semibold w-4 ${
                            isCorrect ? 'text-sage' : 'text-slate'
                          }`}
                        >
                          {label}.
                        </span>
                        <span>{option}</span>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="text-sm leading-relaxed text-charcoal whitespace-pre-wrap break-words">
                  {correct_answer}
                </p>
              )}

              {explanation && (
                <div className="mt-4 pt-3 border-t border-border-subtle">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate mb-1">
                    Explanation
                  </p>
                  <p className="text-sm leading-relaxed text-charcoal whitespace-pre-wrap break-words">
                    {explanation}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
