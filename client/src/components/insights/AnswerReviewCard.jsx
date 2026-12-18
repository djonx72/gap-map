import MathText from '../math/MathText.jsx'
/**
 * AnswerReviewCard — expandable review card for a single student answer.
 */
import { useState, useId } from 'react'
import TypeBadge from '../dashboard/TypeBadge.jsx'

function VerdictChip({ analysed, isCorrect }) {
  if (!analysed) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap bg-paper text-slate border-border">
        Awaiting analysis
      </span>
    )
  }

  if (isCorrect) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap bg-sage-light text-sage-dark border-sage-border">
        Correct
      </span>
    )
  }

  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap bg-border-subtle text-charcoal border-border-input">
      Needs work
    </span>
  )
}

export default function AnswerReviewCard({ answer, onToggleAnnounce }) {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()

  if (!answer) return null

  const {
    topic,
    type,
    question_text,
    options,
    student_answer,
    correct_answer,
    analysed,
    is_correct,
    root_gap,
    explanation,
    teacher_report,
  } = answer

  function handleToggle() {
    const next = !expanded
    setExpanded(next)
    if (onToggleAnnounce) {
      onToggleAnnounce(
        next ? `Expanded answer details for ${topic}.` : `Collapsed answer details for ${topic}.`
      )
    }
  }

  const isMcq = type === 'mcq' && Array.isArray(options) && options.length > 0

  return (
    <article className="rounded-2xl border border-border bg-surface overflow-hidden transition-colors duration-150">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={handleToggle}
        className="w-full text-left px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 cursor-pointer bg-transparent transition-colors duration-150"
      >
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <TypeBadge type={type} />
            <span className="text-xs font-medium text-slate">{topic}</span>
          </div>

          <p className={`text-sm font-medium text-ink ${expanded ? '' : 'truncate'}`}>
            <MathText>{question_text}</MathText>
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <VerdictChip analysed={analysed} isCorrect={is_correct} />
          <span className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-slate" aria-hidden="true">
            <span>{expanded ? 'Hide' : 'Review'}</span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              className="transition-transform duration-200 ease-out"
              style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
            >
              <path
                d="M3.5 6L8 10.5L12.5 6"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </div>
      </button>

      <div
        id={panelId}
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${
          expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-5 pb-5 pt-4 border-t border-border-subtle flex flex-col gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-1 text-slate">
                Question
              </p>
              <p className="text-sm leading-relaxed text-ink">
                <MathText>{question_text}</MathText>
              </p>
            </div>

            {isMcq && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider mb-2 text-slate">
                  Options
                </p>
                <ul className="flex flex-col gap-1.5 list-none m-0 p-0">
                  {options.map((opt, idx) => {
                    const isPicked = opt === student_answer
                    const isRight = opt === correct_answer
                    const letter = String.fromCharCode(65 + idx)

                    let optionClasses = 'bg-paper border-border text-charcoal font-normal'
                    if (isRight) {
                      optionClasses = 'bg-sage-light border-sage-border text-sage-dark font-semibold'
                    } else if (isPicked && !isRight) {
                      optionClasses = 'bg-amber-light border-amber/40 text-amber-dark font-semibold'
                    }

                    return (
                      <li
                        key={`${letter}-${opt}`}
                        className={`px-3.5 py-2 rounded-lg border text-sm flex flex-wrap items-center justify-between gap-2 ${optionClasses}`}
                      >
                        <span>
                          <span className="mr-2 text-slate">{letter}.</span>
                          <MathText>{opt}</MathText>
                        </span>

                        <span className="text-xs font-medium">
                          {isPicked && isRight
                            ? "Student's pick · Correct"
                            : isPicked
                              ? "Student's pick"
                              : isRight
                                ? 'Correct answer'
                                : null}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg p-3.5 border border-border bg-paper">
                <p className="text-xs font-semibold uppercase tracking-wider mb-1 text-slate">
                  Student&apos;s answer
                </p>
                <p className={`text-sm leading-relaxed ${student_answer?.trim() ? 'text-charcoal' : 'text-slate'}`}>
                  {student_answer?.trim() ? <MathText>{student_answer}</MathText> : 'No answer submitted'}
                </p>
              </div>

              <div className="rounded-lg p-3.5 border border-border bg-paper">
                <p className="text-xs font-semibold uppercase tracking-wider mb-1 text-slate">
                  Correct answer
                </p>
                <p className="text-sm leading-relaxed text-charcoal">
                  <MathText>{correct_answer}</MathText>
                </p>
              </div>
            </div>

            {!analysed ? (
              <p className="text-sm px-4 py-3 rounded-lg border border-border bg-paper text-slate">
                This answer hasn&apos;t been analysed yet.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {root_gap && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider mb-1 text-slate">
                      Area to review
                    </p>
                    <p className="text-sm font-medium leading-relaxed text-ink">
                      <MathText>{root_gap}</MathText>
                    </p>
                  </div>
                )}

                {explanation && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider mb-1 text-slate">
                      Explanation given to the student
                    </p>
                    <p className="text-sm leading-relaxed text-charcoal">
                      <MathText>{explanation}</MathText>
                    </p>
                  </div>
                )}

                {teacher_report && (
                  <div className="rounded-r-lg px-4 py-3.5 bg-paper border-l-[3px] border-ink">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink">
                        Diagnostic note for you
                      </p>
                      <span className="text-xs text-slate">
                        Visible only to teachers
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-charcoal">
                      <MathText>{teacher_report}</MathText>
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
