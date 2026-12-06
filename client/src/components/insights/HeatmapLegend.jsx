/**
 * HeatmapLegend — four palette-tinted swatches with labels and actual thresholds.
 *
 * Props:
 *  - thresholds: { strong: number, weak: number } (defaults to { strong: 0.8, weak: 0.5 })
 */

import { HEATMAP_LEVEL_STYLES } from './heatmapStyles.js'

export default function HeatmapLegend({ thresholds = { strong: 0.8, weak: 0.5 } }) {
  const strongPct = Math.round((thresholds?.strong ?? 0.8) * 100)
  const weakPct = Math.round((thresholds?.weak ?? 0.5) * 100)

  const items = [
    { key: 'strong', text: `Strong ${strongPct}%+` },
    { key: 'weak', text: `Needs work ${weakPct}–${strongPct - 1}%` },
    { key: 'critical', text: `Critical below ${weakPct}%` },
    { key: 'none', text: 'No data' },
  ]

  return (
    <div
      className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs"
      style={{ color: '#26313D' }}
      aria-label="Heatmap colour key"
    >
      {items.map(({ key, text }) => {
        const swatch = HEATMAP_LEVEL_STYLES[key]
        return (
          <span key={key} className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block w-3.5 h-3.5 rounded-sm border shrink-0"
              style={{
                backgroundColor: swatch.backgroundColor,
                borderColor: swatch.borderColor,
              }}
            />
            <span style={{ color: '#26313D' }}>{text}</span>
          </span>
        )
      })}
    </div>
  )
}
