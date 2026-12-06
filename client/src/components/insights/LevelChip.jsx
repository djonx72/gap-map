/**
 * LevelChip — small pill reusing the heatmap's exact level tints and text colours
 * so severity indicators stay consistent across the Insights experience.
 *
 * Props:
 *  - level: 'strong' | 'weak' | 'critical' | 'none'
 */
import { HEATMAP_LEVEL_STYLES } from './heatmapStyles.js'

const LEVEL_LABELS = {
  strong: 'Strong',
  weak: 'Needs work',
  critical: 'Critical',
  none: 'No data',
}

export default function LevelChip({ level = 'none' }) {
  const style = HEATMAP_LEVEL_STYLES[level] ?? HEATMAP_LEVEL_STYLES.none
  const label = LEVEL_LABELS[level] ?? LEVEL_LABELS.none

  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap"
      style={{
        backgroundColor: style.backgroundColor,
        color: style.color,
        borderColor: style.borderColor,
      }}
    >
      {label}
    </span>
  )
}
