/**
 * ClassOverviewStats — 4-card overview strip for the teacher class dashboard.
 */
import { Users, FileQuestion, CheckCircle2, TrendingUp } from 'lucide-react'

export default function ClassOverviewStats({ overview }) {
  if (!overview) return null

  const cards = [
    {
      label: 'Enrolled students',
      value: overview.student_count,
      Icon: Users,
    },
    {
      label: 'Questions assigned',
      value: overview.question_count,
      Icon: FileQuestion,
    },
    {
      label: 'Analysed answers',
      value: overview.analyzed_submissions,
      Icon: CheckCircle2,
    },
    {
      label: 'Average performance',
      value: overview.average_performance !== null ? `${overview.average_performance}%` : '—',
      Icon: TrendingUp,
    },
  ]

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map(({ label, value, Icon }) => (
        <div
          key={label}
          className="rounded-xl border p-5 flex flex-col gap-2"
          style={{
            backgroundColor: '#FDFCF9',
            borderColor: '#E2DED8',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider" style={{ color: '#8A94A6' }}>
              {label}
            </span>
            <Icon size={16} style={{ color: '#8A94A6' }} aria-hidden="true" />
          </div>
          <p className="font-display text-3xl font-semibold" style={{ color: '#16293B' }}>
            {value}
          </p>
        </div>
      ))}
    </div>
  )
}
