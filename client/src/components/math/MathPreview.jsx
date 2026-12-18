import { containsMath } from '../../lib/mathTokenize.js'
import MathText from './MathText.jsx'

export default function MathPreview({ value }) {
  if (!containsMath(value)) return null
  return (
    <div className="mt-1 text-sm text-charcoal rounded-lg border border-border bg-paper px-3 py-2">
      <div className="text-xs font-medium text-slate mb-1">Preview</div>
      <div className="whitespace-pre-wrap break-words"><MathText>{value}</MathText></div>
    </div>
  )
}

export function MathHelp() {
  return (
    <p className="text-xs text-slate">
      Use LaTeX for math, for example <code>{'$\\frac{1}{2}$'}</code>,{' '}
      <code>{'$x^2$'}</code> or <code>{'$H_2O$'}</code>.
    </p>
  )
}
