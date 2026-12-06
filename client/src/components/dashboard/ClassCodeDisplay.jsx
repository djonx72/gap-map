/**
 * ClassCodeDisplay — prominent display for the class code with a copy button.
 */
import { useState, useRef } from 'react'

export default function ClassCodeDisplay({ name, subject, code }) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef(null)

  const handleCopy = () => {
    navigator.clipboard.writeText(code)
    setCopied(true)

    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setCopied(false), 2000)
  }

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
          <span className="font-mono text-3xl md:text-4xl font-semibold tracking-wider text-charcoal">
            {code}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors duration-150 cursor-pointer ${
              copied
                ? 'bg-sage-light text-sage-dark'
                : 'bg-control-bg text-charcoal hover:bg-border'
            }`}
            aria-live="polite"
          >
            {copied ? 'Copied!' : 'Copy code'}
          </button>
        </div>
      </div>
    </div>
  )
}
