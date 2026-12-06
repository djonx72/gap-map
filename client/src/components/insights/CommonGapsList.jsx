/**
 * CommonGapsList — up to 5 root gaps with answer counts and slim proportional bars.
 *
 * Props:
 *  - gaps: [{ root_gap: string, count: number }]
 */
export default function CommonGapsList({ gaps = [] }) {
  const visible = (gaps ?? []).slice(0, 5)

  if (visible.length === 0) {
    return (
      <div
        className="rounded-2xl border px-5 py-6 text-sm"
        style={{
          backgroundColor: '#FDFCF9',
          borderColor: '#E2DED8',
          color: '#8A94A6',
        }}
      >
        No common gaps to show yet.
      </div>
    )
  }

  const maxCount = Math.max(...visible.map(g => g.count || 0), 1)

  return (
    <ul
      className="rounded-2xl border list-none m-0 p-0 overflow-hidden"
      style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
    >
      {visible.map((gap, idx) => {
        const ratioPct = Math.round(((gap.count || 0) / maxCount) * 100)
        return (
          <li
            key={`${idx}-${gap.root_gap}`}
            className="px-5 py-4 border-b last:border-b-0 flex flex-col gap-2"
            style={{ borderColor: '#EFECE6' }}
          >
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4">
              <p className="text-sm font-medium leading-snug" style={{ color: '#16293B' }}>
                {gap.root_gap}
              </p>
              <span
                className="text-xs font-medium tabular-nums whitespace-nowrap shrink-0"
                style={{ color: '#8A94A6' }}
              >
                {gap.count} {gap.count === 1 ? 'answer' : 'answers'}
              </span>
            </div>

            <div
              className="w-full h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: 'color-mix(in srgb, #8A94A6 16%, #F6F5F1)' }}
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(ratioPct, 4)}%`,
                  backgroundColor: '#E2963C',
                }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
