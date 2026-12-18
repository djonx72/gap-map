import Reveal from '../motion/Reveal.jsx'

const TRUST_PRINCIPLES = [
  {
    title: 'Teachers stay in charge',
    body: "Every diagnosis shows the student's answer beside it, so teachers can verify the reasoning and decide what to reteach.",
  },
  {
    title: 'Private by design',
    body: "Students see plain-language feedback on their own work and never see teacher notes or each other's results.",
  },
  {
    title: 'Names stay out of the AI',
    body: 'Student names, emails and user IDs are never sent to the AI when analysing answers or generating class summaries.',
  },
  {
    title: 'Separate by school',
    body: 'Everything is scoped to a school code and class, and teachers can access only the classes they own.',
  },
]

export default function TrustSection() {
  return (
    <section
      id="trust"
      aria-labelledby="trust-heading"
      className="gm-cv-section max-w-6xl mx-auto px-6 py-16 md:py-24"
    >
      <div className="max-w-2xl flex flex-col gap-3 mb-12">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
          Trust &amp; privacy
        </p>
        <h2
          id="trust-heading"
          className="font-display text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.02em] leading-[1.16] text-ink"
        >
          AI-assisted. Teacher-led.
        </h2>
      </div>

      <div className="stagger grid grid-cols-1 sm:grid-cols-2 gap-6">
        {TRUST_PRINCIPLES.map((item, idx) => (
          <Reveal key={item.title} index={idx}>
            <article
              className="h-full rounded-2xl border border-slate/25 bg-surface p-6 flex flex-col gap-2.5"
              style={{ boxShadow: 'var(--shadow-sm)' }}
            >
              <h3 className="font-display text-lg font-semibold text-ink">
                {item.title}
              </h3>
              <p className="text-sm leading-relaxed text-charcoal max-w-[54ch]">
                {item.body}
              </p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  )
}
