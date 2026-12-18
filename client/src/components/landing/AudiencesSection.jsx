import { useState } from 'react'
import { AnimatedTabs, Spotlight } from '../motion/index.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

const AUDIENCE_TABS = [
  { id: 'teachers', label: 'Teachers', panelId: 'audience-panel-teachers' },
  { id: 'students', label: 'Students', panelId: 'audience-panel-students' },
]

const AUDIENCE_CONTENT = {
  teachers: [
    {
      num: '01',
      text: 'Build a reusable question bank and publish quizzes in minutes.',
    },
    {
      num: '02',
      text: 'See class-wide gaps and students needing attention on one screen.',
    },
    {
      num: '03',
      text: 'Generate a next-lesson summary with check-in names and a warm-up question.',
    },
  ],
  students: [
    {
      num: '01',
      text: 'Join a class with a six-character code and take quizzes on any device.',
    },
    {
      num: '02',
      text: 'Get plain-language explanations and a clear next step after submitting.',
    },
    {
      num: '03',
      text: "Never see the teacher's private notes or another student's results.",
    },
  ],
}

export default function AudiencesSection() {
  const reduced = useReducedMotion()
  const [role, setRole] = useState('teachers')

  return (
    <section
      id="audiences"
      aria-labelledby="audiences-heading"
      className="gm-cv-section border-t border-border bg-surface"
    >
      <div className="max-w-6xl mx-auto px-6 py-16 md:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-xl flex flex-col gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
              For schools
            </p>
            <h2
              id="audiences-heading"
              className="font-display text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.02em] leading-[1.16] text-ink"
            >
              Built for the people in the classroom.
            </h2>
          </div>

          <AnimatedTabs
            mode="tabs"
            options={AUDIENCE_TABS}
            value={role}
            onChange={setRole}
            ariaLabel="Classroom role"
            size="md"
          />
        </div>

        <div className="grid">
          {AUDIENCE_TABS.map((tab) => {
            const isActive = role === tab.id
            const cards = AUDIENCE_CONTENT[tab.id]
            return (
              <div
                key={tab.id}
                id={tab.panelId}
                role="tabpanel"
                aria-label={tab.label}
                hidden={!isActive}
                className="col-start-1 row-start-1 grid grid-cols-1 md:grid-cols-3 gap-6"
                style={{
                  animation:
                    isActive && !reduced
                      ? 'gm-rise 260ms var(--ease-out) both'
                      : 'none',
                }}
              >
                {cards.map((item) => (
                  <Spotlight
                    key={item.num}
                    className="lift rounded-2xl border border-slate/25 bg-paper p-6 flex flex-col gap-4"
                    style={{ boxShadow: 'var(--shadow-sm)' }}
                  >
                    <span className="font-display text-xl font-medium tabular-nums text-amber leading-none">
                      {item.num}
                    </span>
                    <p className="text-base leading-relaxed text-ink font-medium">
                      {item.text}
                    </p>
                  </Spotlight>
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
