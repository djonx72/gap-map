import { useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { getRequestAccessHref, REQUEST_ACCESS_FALLBACK } from '../../lib/requestAccess.js'

const FAQ_ITEMS = [
  {
    id: 'access',
    question: 'How do teachers and students get in?',
    answer:
      'Both teachers and students sign up using their school code from the GapMap team. Once registered, students join each class with a six-character class code shared by their teacher.',
  },
  {
    id: 'notes',
    question: "Do students see the AI's notes about them?",
    answer:
      "No. Students only receive plain-language explanations and a concrete next step for their own answers. The teacher's diagnostic notes stay private.",
  },
  {
    id: 'accuracy',
    question: 'Is the AI always right?',
    answer:
      "No. Diagnoses are AI-assisted and always shown alongside the student's actual answer so teachers can judge for themselves. Multiple-choice marking is done deterministically by the system, not the AI.",
  },
  {
    id: 'subjects',
    question: 'Which subjects work?',
    answer:
      'Any subject and class level can run quizzes and view topic-level insights. AI feedback can name concepts in every subject; prerequisite tracing and concept-level analytics use a curated concept map where one is available.',
  },
  {
    id: 'ai-privacy',
    question: 'What is sent to the AI?',
    answer:
      "Answers and anonymised class aggregates are analysed by Google's Gemini API. Student names, email addresses, and user IDs are never sent.",
  },
  {
    id: 'pilot',
    question: 'Can my school try it?',
    isPilotItem: true,
  },
]

export default function FaqSection() {
  const reduced = useReducedMotion()
  const [openId, setOpenId] = useState(FAQ_ITEMS[0].id)
  const requestHref = getRequestAccessHref()
  const isExternal = Boolean(requestHref && !requestHref.startsWith('mailto:'))

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="gm-cv-section border-t border-border bg-surface"
    >
      <div className="max-w-4xl mx-auto px-6 py-16 md:py-24">
        <div className="flex flex-col gap-3 mb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
            FAQ
          </p>
          <h2
            id="faq-heading"
            className="font-display text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.02em] leading-[1.16] text-ink"
          >
            Common questions.
          </h2>
        </div>

        <div className="divide-y divide-border border-y border-border">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id
            const panelId = `faq-panel-${item.id}`
            const buttonId = `faq-btn-${item.id}`

            return (
              <div key={item.id}>
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left text-base font-medium text-ink hover:text-amber-dark transition-colors duration-150 cursor-pointer"
                  >
                    <span>{item.question}</span>
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                      className="shrink-0 text-slate"
                      style={{
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: reduced ? 'none' : 'transform 200ms var(--ease-out)',
                      }}
                    >
                      <path
                        d="M3.5 6L8 10.5L12.5 6"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </h3>

                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className="grid"
                  style={{
                    gridTemplateRows: isOpen ? '1fr' : '0fr',
                    transition: reduced ? 'none' : 'grid-template-rows 240ms var(--ease-out)',
                  }}
                >
                  <div className="overflow-hidden">
                    <div className="pb-5 pr-8 text-sm leading-relaxed text-charcoal max-w-[65ch]">
                      {item.isPilotItem ? (
                        requestHref ? (
                          <p>
                            Yes — schools can join our pilot cohort.{' '}
                            <a
                              href={requestHref}
                              target={isExternal ? '_blank' : undefined}
                              rel={isExternal ? 'noopener noreferrer' : undefined}
                              className="link-slide font-medium text-amber-dark"
                            >
                              Request pilot access
                            </a>
                            .
                          </p>
                        ) : (
                          <p>{REQUEST_ACCESS_FALLBACK}</p>
                        )
                      ) : (
                        <p>{item.answer}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
