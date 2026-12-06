/**
 * heatmapStyles.js — shared palette-derived tints and accessible text colours
 * for the gap heatmap cells and legend.
 */
export const HEATMAP_LEVEL_STYLES = {
  strong: {
    backgroundColor: 'color-mix(in srgb, #7A9B76 18%, #F6F5F1)',
    color: 'color-mix(in srgb, #7A9B76 48%, #16293B)',
    borderColor: 'color-mix(in srgb, #7A9B76 34%, #F6F5F1)',
    label: 'strong',
  },
  weak: {
    backgroundColor: 'color-mix(in srgb, #E2963C 18%, #F6F5F1)',
    color: 'color-mix(in srgb, #E2963C 40%, #16293B)',
    borderColor: 'color-mix(in srgb, #E2963C 34%, #F6F5F1)',
    label: 'needs work',
  },
  critical: {
    backgroundColor: '#F7E9E7',
    color: 'color-mix(in srgb, #C0463E 82%, #16293B)',
    borderColor: 'color-mix(in srgb, #C0463E 26%, #F7E9E7)',
    label: 'critical',
  },
  none: {
    backgroundColor: '#F6F5F1',
    color: '#8A94A6',
    borderColor: '#E2DED8',
    label: 'no data',
  },
}
