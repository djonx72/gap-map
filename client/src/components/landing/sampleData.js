/**
 * Sample data for the public landing page hero heatmap.
 * Visibly labelled "Sample data" in the UI.
 */

export const NAV_LINKS = [
  { id: 'how-it-works', label: 'How it works' },
  { id: 'root-cause', label: 'Root cause' },
  { id: 'for-schools', label: 'For schools' },
  { id: 'trust', label: 'Trust' },
  { id: 'faq', label: 'FAQ' },
]

export const HERO_CONCEPTS = [
  'Place value',
  'Equiv. fractions',
  'Adding fractions',
  'Linear equations',
  'Ratios',
]

// 6 students x 5 concepts; column 1 ("Equiv. fractions") has 4 of 6 students below 50%
export const HERO_ROWS = [
  { name: 'Ama B.',   scores: [92, 33, 45, 85, 78] },
  { name: 'Esi M.',   scores: [88, 25, 50, 80, 82] },
  { name: 'Kofi O.',  scores: [84, 42, 60, 75, 88] },
  { name: 'Kwame A.', scores: [95, 54, 58, 90, 85] },
  { name: 'Nana Y.',  scores: [80, 38, 40, 72, 68] },
  { name: 'Yaw D.',   scores: [90, 52, 65, 82, 91] },
]

export const HERO_GAP_COLUMN_INDEX = 1

export const HERO_TOUR_STOPS = [
  {
    row: 1,
    col: 1,
    note: 'Mixed up numerator and denominator',
  },
  {
    row: 0,
    col: 1,
    note: 'Added to numerator instead of scaling both',
  },
  {
    row: 4,
    col: 2,
    note: 'Added denominators directly without common base',
  },
]

export function getCellDiagnosisNote(rowIdx, colIdx, pct) {
  const stop = HERO_TOUR_STOPS.find((s) => s.row === rowIdx && s.col === colIdx)
  if (stop) return stop.note
  if (pct >= 80) return 'Consistent accuracy across quiz items'
  if (pct >= 50) return 'Partial mastery; needs guided practice'
  return 'Recurring error on prerequisite step'
}
