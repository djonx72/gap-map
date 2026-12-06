/**
 * GapHeatmap — interactive Students x Topics colour-coded diagnostic grid.
 *
 * Colour coding (per PRD F5):
 *  - strong (green):         accuracy >= 75%
 *  - weak (yellow/amber):    accuracy 40% - 74%
 *  - critical (red/brick):   accuracy < 40%
 *  - not_attempted (neutral)
 */
import EmptyState from './EmptyState.jsx'

const CELL_STYLES = {
  strong: {
    bg: '#EDF2EC',
    color: '#3A6E37',
    border: '#C8DEC5',
    label: 'Strong',
  },
  weak: {
    bg: '#FDF4E7',
    color: '#A86210',
    border: '#F0D5AC',
    label: 'Weak',
  },
  critical: {
    bg: '#F7E9E7',
    color: '#C0463E',
    border: '#E9C5C1',
    label: 'Critical gap',
  },
  not_attempted: {
    bg: '#F2F0EB',
    color: '#8A94A6',
    border: '#E2DED8',
    label: 'Not attempted',
  },
}

export default function GapHeatmap({ topics = [], students = [], onSelectStudent, onSelectTopic }) {
  if (students.length === 0) {
    return (
      <EmptyState
        heading="No students enrolled yet"
        body="Share your class code with students. Once they join and complete questions, their topic heatmap will appear here."
      />
    )
  }

  if (topics.length === 0) {
    return (
      <EmptyState
        heading="No topics to map yet"
        body="Add questions to this class to start tracking student mastery and root gaps across topics."
      />
    )
  }

  return (
    <div
      className="rounded-2xl border overflow-hidden"
      style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
    >
      {/* Legend & hint */}
      <div
        className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-b"
        style={{ borderColor: '#E2DED8' }}
      >
        <p className="text-xs" style={{ color: '#8A94A6' }}>
          Click any <strong style={{ color: '#26313D' }}>student</strong> or{' '}
          <strong style={{ color: '#26313D' }}>topic</strong> to drill down into AI diagnostic reports.
        </p>

        <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
          {(['strong', 'weak', 'critical', 'not_attempted']).map(key => (
            <span key={key} className="inline-flex items-center gap-1.5" style={{ color: '#26313D' }}>
              <span
                className="inline-block w-3 h-3 rounded-sm border"
                style={{
                  backgroundColor: CELL_STYLES[key].bg,
                  borderColor: CELL_STYLES[key].border,
                }}
                aria-hidden="true"
              />
              {CELL_STYLES[key].label}
            </span>
          ))}
        </div>
      </div>

      {/* Scrollable grid */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr style={{ backgroundColor: '#F6F5F1', borderBottom: '1px solid #E2DED8' }}>
              <th
                scope="col"
                className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider sticky left-0 z-10 min-w-[180px]"
                style={{ backgroundColor: '#F6F5F1', color: '#8A94A6' }}
              >
                Student
              </th>
              {topics.map(t => (
                <th key={t.topic} scope="col" className="px-3 py-3.5 min-w-[140px]">
                  <button
                    type="button"
                    onClick={() => onSelectTopic?.(t.topic)}
                    className="text-left group cursor-pointer bg-transparent border-0 p-0 w-full"
                    title={`Inspect ${t.topic} across all students`}
                  >
                    <div
                      className="text-xs font-semibold group-hover:underline truncate max-w-[160px]"
                      style={{ color: '#16293B' }}
                    >
                      {t.topic}
                    </div>
                    <div className="text-[11px] font-normal mt-0.5" style={{ color: '#8A94A6' }}>
                      {t.struggling_count > 0
                        ? `${t.struggling_count} struggling`
                        : t.average_accuracy !== null
                          ? `${t.average_accuracy}% avg`
                          : 'No attempts'}
                    </div>
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {students.map((student, idx) => (
              <tr
                key={student.id}
                style={{
                  borderTop: idx === 0 ? 'none' : '1px solid #EDEAE3',
                }}
              >
                <th
                  scope="row"
                  className="px-5 py-3.5 font-medium text-sm sticky left-0 z-10"
                  style={{ backgroundColor: '#FDFCF9' }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectStudent?.(student.id)}
                    className="text-left cursor-pointer bg-transparent border-0 p-0 hover:underline"
                    style={{ color: '#16293B' }}
                  >
                    <div className="font-semibold">{student.full_name}</div>
                    <div className="text-xs font-normal" style={{ color: '#8A94A6' }}>
                      {student.accuracy !== null
                        ? `${student.accuracy}% (${student.correct_count}/${student.answered_count})`
                        : 'No submissions'}
                    </div>
                  </button>
                </th>

                {topics.map(t => {
                  const cell = student.cells?.[t.topic] || { status: 'not_attempted', accuracy: null }
                  const style = CELL_STYLES[cell.status] || CELL_STYLES.not_attempted

                  return (
                    <td key={t.topic} className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectStudent?.(student.id)}
                        className="w-full px-3 py-2 rounded-lg border text-left transition-transform duration-100 hover:scale-[1.02] cursor-pointer"
                        style={{
                          backgroundColor: style.bg,
                          borderColor: style.border,
                          color: style.color,
                        }}
                        title={
                          cell.top_root_gap
                            ? `Root gap: ${cell.top_root_gap}`
                            : `${style.label}${cell.accuracy !== null ? ` (${cell.accuracy}%)` : ''}`
                        }
                      >
                        <div className="text-xs font-semibold">
                          {cell.accuracy !== null ? `${cell.accuracy}%` : '—'}
                        </div>
                        <div className="text-[11px] truncate opacity-90">
                          {cell.top_root_gap || style.label}
                        </div>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
