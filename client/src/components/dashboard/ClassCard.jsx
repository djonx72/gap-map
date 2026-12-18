/**
 * ClassCard — a single class summary card for the teacher's class list.
 * Uses Spotlight + .lift on hover-capable devices and nudges the chevron arrow.
 */
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import Spotlight from '../motion/Spotlight.jsx'

export default function ClassCard({ id, name, subject, code }) {
  return (
    <Spotlight
      as={Link}
      to={`/class/${id}`}
      className="group lift block p-6 bg-surface rounded-xl border border-border hover:border-border-input transition-[border-color,transform,box-shadow] duration-150 outline-none focus-visible:outline-2 focus-visible:outline-amber focus-visible:outline-offset-2"
      style={{ boxShadow: 'var(--shadow-sm)' }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold mb-1 text-ink truncate">
            {name}
          </h3>
          <p className="text-sm mb-4 text-slate">
            {subject}
          </p>
          <div className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-control-bg text-charcoal tabular-nums">
            {code}
          </div>
        </div>
        <div className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center transition-colors duration-150 bg-border-subtle text-slate group-hover:text-ink">
          <ChevronRight
            size={18}
            aria-hidden="true"
            className="gm-arrow-nudge transition-transform duration-150"
          />
        </div>
      </div>
    </Spotlight>
  )
}
