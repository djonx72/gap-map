/**
 * ClassCodeDisplay — prominent display for the class code with a staggered
 * character flip-in once and a press-feedback copy button with aria-live.
 */
import { useState, useRef, useEffect } from 'react'

export default function ClassCodeDisplay({ name, subject, code = '' }) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const handleCopy = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {})
    }
    setCopied(true)

    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setCopied(false), 2000)
  }

  const chars = String(code || '').split('')

  return (
    <div className="w-full rounded-2xl p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-border bg-surface">
      <div>
        <h1 className="font-display text-3xl font-semibold mb-1 text-ink">
          {name}
        </h1>
        <p className="text-sm font-medium text-slate">
          {subject}
        </p>
      </div>

      <div className="flex flex-col items-start md:items-end gap-2">
        <p className="text-xs font-medium uppercase tracking-wider text-slate">
          Class Code
        </p>
        <div className="flex items-center gap-3">
          <span
            className="font-mono text-3xl md:text-4xl font-semibold tracking-wider text-charcoal tabular-nums"
            aria-label={code}
          >
            {chars.map((ch, idx) => (
              <span
                key={`${code}-${idx}`}
                aria-hidden="true"
                className="gm-char-flip"
                style={{ '--i': idx }}
              >
                {ch}
              </span>
            ))}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className={`press px-4 py-2 rounded-lg text-sm font-semibold transition-colors duration-150 cursor-pointer ${
              copied
                ? 'bg-sage-light text-sage-dark border border-sage-border'
                : 'bg-control-bg text-charcoal hover:bg-border border border-transparent'
            }`}
          >
            {copied ? 'Copied' : 'Copy code'}
          </button>
          <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {copied ? `Class code ${code} copied to clipboard.` : ''}
          </span>
        </div>
      </div>
    </div>
  )
}
