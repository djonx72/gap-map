/**
 * AnswerReviewCard — expandable review card for a single student answer.
 *
 * Collapsed: TypeBadge, topic, truncated question text, verdict chip.
 * Expanded: full question text, MCQ options (when applicable), student's answer,
 * correct answer, and for analysed answers: root gap, student explanation, and
 * the clearly-labelled teacher-only diagnostic note.
 *
 * Props:
 *  - answer: student answer object
 *  - onToggleAnnounce: (message: string) => void
 */
import { useState, useId } from 'react'
import TypeBadge from '../dashboard/TypeBadge.jsx'

function VerdictChip({ analysed, isCorrect }) {
  if (!analysed) {
    return (
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap"
        style={{
          backgroundColor: '#F6F5F1',
          color: '#8A94A6',
          borderColor: '#E2DED8',
        }}
      >
        Awaiting analysis
      </span>
    )
  }

  if (isCorrect) {
    return (
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap"
        style={{
          backgroundColor: 'color-mix(in srgb, #7A9B76 18%, #F6F5F1)',
          color: 'color-mix(in srgb, #7A9B76 48%, #16293B)',
          borderColor: 'color-mix(in srgb, #7A9B76 34%, #F6F5F1)',
        }}
      >
        Correct
      </span>
    )
  }

  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap"
      style={{
        backgroundColor: '#EFECE6',
        color: '#26313D',
        borderColor: '#D5D2CB',
      }}
    >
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
    <article
      className="rounded-2xl border overflow-hidden transition-colors duration-150"
      style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={handleToggle}
        className="w-full text-left px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 cursor-pointer transition-colors duration-150"
        style={{ backgroundColor: 'transparent' }}
      >
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <TypeBadge type={type} />
            <span className="text-xs font-medium" style={{ color: '#8A94A6' }}>
              {topic}
            </span>
          </div>

          <p
            className={`text-sm font-medium ${expanded ? '' : 'truncate'}`}
            style={{ color: '#16293B' }}
          >
            {question_text}
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <VerdictChip analysed={analysed} isCorrect={is_correct} />
          <span
            className="text-xs font-medium whitespace-nowrap"
            style={{ color: '#8A94A6' }}
            aria-hidden="true"
          >
            {expanded ? 'Hide' : 'Review'}
          </span>
        </div>
      </button>

      {/* Smooth height transition via CSS grid rows */}
      <div
        id={panelId}
        className="grid transition-[grid-template-rows] duration-200 ease-out"
        style={{ gridTemplateRows: expanded ? '1fr' : '0fr' }}
      >
        <div className="overflow-hidden">
          <div
            className="px-5 pb-5 pt-4 border-t flex flex-col gap-4"
            style={{ borderColor: '#EFECE6' }}
          >
            {/* Full question text */}
            <div>
              <p
                className="text-xs font-semibold uppercase tracking-wider mb-1"
                style={{ color: '#8A94A6' }}
              >
                Question
              </p>
              <p className="text-sm leading-relaxed" style={{ color: '#16293B' }}>
                {question_text}
              </p>
            </div>

            {/* MCQ options with student pick & correct option marked by color/weight (no icons) */}
            {isMcq && (
              <div>
                <p
                  className="text-xs font-semibold uppercase tracking-wider mb-2"
                  style={{ color: '#8A94A6' }}
                >
                  Options
                </p>
                <ul className="flex flex-col gap-1.5 list-none m-0 p-0">
                  {options.map((opt, idx) => {
                    const isPicked = opt === student_answer
                    const isRight = opt === correct_answer
                    const letter = String.fromCharCode(65 + idx)

                    let bg = '#F6F5F1'
                    let border = '#E2DED8'
                    let textColor = '#26313D'
                    let weightClass = 'font-normal'

                    if (isRight) {
                      bg = 'color-mix(in srgb, #7A9B76 16%, #F6F5F1)'
                      border = 'color-mix(in srgb, #7A9B76 42%, #F6F5F1)'
                      textColor = 'color-mix(in srgb, #7A9B76 48%, #16293B)'
                      weightClass = 'font-semibold'
                    } else if (isPicked && !isRight) {
                      bg = 'color-mix(in srgb, #E2963C 16%, #F6F5F1)'
                      border = 'color-mix(in srgb, #E2963C 42%, #F6F5F1)'
                      textColor = 'color-mix(in srgb, #E2963C 40%, #16293B)'
                      weightClass = 'font-semibold'
                    }

                    return (
                      <li
                        key={`${letter}-${opt}`}
                        className={`px-3.5 py-2 rounded-lg border text-sm flex flex-wrap items-center justify-between gap-2 ${weightClass}`}
                        style={{ backgroundColor: bg, borderColor: border, color: textColor }}
                      >
                        <span>
                          <span className="mr-2" style={{ color: '#8A94A6' }}>
                            {letter}.
                          </span>
                          {opt}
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

            {/* Student's answer & Correct answer blocks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div
                className="rounded-lg p-3.5 border"
                style={{ backgroundColor: '#F6F5F1', borderColor: '#E2DED8' }}
              >
                <p
                  className="text-xs font-semibold uppercase tracking-wider mb-1"
                  style={{ color: '#8A94A6' }}
                >
                  Student&apos;s answer
                </p>
                <p
                  className="text-sm leading-relaxed"
                  style={{ color: student_answer?.trim() ? '#26313D' : '#8A94A6' }}
                >
                  {student_answer?.trim() ? student_answer : 'No answer submitted'}
                </p>
              </div>

              <div
                className="rounded-lg p-3.5 border"
                style={{ backgroundColor: '#F6F5F1', borderColor: '#E2DED8' }}
              >
                <p
                  className="text-xs font-semibold uppercase tracking-wider mb-1"
                  style={{ color: '#8A94A6' }}
                >
                  Correct answer
                </p>
                <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
                  {correct_answer}
                </p>
              </div>
            </div>

            {/* Diagnostic blocks or awaiting analysis notice */}
            {!analysed ? (
              <p
                className="text-sm px-4 py-3 rounded-lg border"
                style={{
                  backgroundColor: '#F6F5F1',
                  borderColor: '#E2DED8',
                  color: '#8A94A6',
                }}
              >
                This answer hasn&apos;t been analysed yet.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {root_gap && (
                  <div>
                    <p
                      className="text-xs font-semibold uppercase tracking-wider mb-1"
                      style={{ color: '#8A94A6' }}
                    >
                      Area to review
                    </p>
                    <p className="text-sm font-medium leading-relaxed" style={{ color: '#16293B' }}>
                      {root_gap}
                    </p>
                  </div>
                )}

                {explanation && (
                  <div>
                    <p
                      className="text-xs font-semibold uppercase tracking-wider mb-1"
                      style={{ color: '#8A94A6' }}
                    >
                      Explanation given to the student
                    </p>
                    <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
                      {explanation}
                    </p>
                  </div>
                )}

                {teacher_report && (
                  <div
                    className="rounded-r-lg px-4 py-3.5"
                    style={{
                      backgroundColor: '#F6F5F1',
                      borderLeft: '3px solid #16293B',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <p
                        className="text-xs font-semibold uppercase tracking-wider"
                        style={{ color: '#16293B' }}
                      >
                        Diagnostic note for you
                      </p>
                      <span className="text-xs" style={{ color: '#8A94A6' }}>
                        Visible only to teachers
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed" style={{ color: '#26313D' }}>
                      {teacher_report}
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
