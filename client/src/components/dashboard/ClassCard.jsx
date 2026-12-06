/**
 * ClassCard — a single class summary card for the teacher's class list.
 * Clickable to navigate to the class's dashboard.
 */
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

export default function ClassCard({ id, name, subject, code }) {
  return (
    <Link
      to={`/class/${id}`}
      className="group block p-6 bg-surface rounded-xl border border-border hover:border-border-input shadow-[0_2px_4px_rgba(0,0,0,0.02)] hover:shadow-[0_4px_8px_rgba(0,0,0,0.05)] transition-all duration-150 outline-none focus-visible:outline-2 focus-visible:outline-amber focus-visible:outline-offset-2"
    >
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-semibold mb-1 text-ink">
            {name}
          </h3>
          <p className="text-sm mb-4 text-slate">
            {subject}
          </p>
          <div className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-[#E8E6E0] text-charcoal">
            {code}
          </div>
        </div>
        <div className="w-8 h-8 rounded-full flex items-center justify-center transition-colors duration-150 bg-[#F0EDE8] text-slate group-hover:text-ink">
          <ChevronRight size={18} />
        </div>
      </div>
    </Link>
  )
}
