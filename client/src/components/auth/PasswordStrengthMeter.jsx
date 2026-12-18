/**
 * PasswordStrengthMeter — segmented strength meter and criteria checklist
 * driven directly by the shared PASSWORD_RULES in lib/passwordRules.js.
 * Reports strength changes via a throttled aria-live="polite" region.
 */
import { useEffect, useRef, useState } from 'react'
import { PASSWORD_RULES } from '../../lib/passwordRules.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

function getStrengthMeta(metCount) {
  if (metCount === 0) return { label: 'Empty', toneClass: 'bg-control-bg', textClass: 'text-slate' }
  if (metCount <= 2) return { label: 'Weak', toneClass: 'bg-brick', textClass: 'text-brick' }
  if (metCount <= 4) return { label: 'Fair', toneClass: 'bg-amber', textClass: 'text-amber-dark' }
  return { label: 'Strong', toneClass: 'bg-sage', textClass: 'text-sage-dark' }
}

export default function PasswordStrengthMeter({ password = '' }) {
  const reduced = useReducedMotion()
  const results = PASSWORD_RULES.map((rule) => ({
    ...rule,
    met: rule.test(password),
  }))
  const metCount = results.filter((r) => r.met).length
  const meta = getStrengthMeta(metCount)

  // Throttled aria-live announcement so typing does not spam screen readers
  const [announcement, setAnnouncement] = useState('')
  const timerRef = useRef(null)

  useEffect(() => {
    if (!password) {
      setAnnouncement('')
      return undefined
    }
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setAnnouncement(
        `Password strength: ${meta.label} (${metCount} of ${PASSWORD_RULES.length} requirements met).`
      )
    }, 450)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [password, metCount, meta.label])

  return (
    <div className="flex flex-col gap-2.5 pt-0.5" data-testid="password-strength-meter">
      <div className="flex items-center justify-between gap-2">
        <div
          className="flex-1 grid grid-cols-5 gap-1.5"
          aria-hidden="true"
        >
          {PASSWORD_RULES.map((rule, idx) => {
            const filled = idx < metCount
            return (
              <div
                key={rule.id}
                className="h-1.5 rounded-full bg-control-bg overflow-hidden"
              >
                <div
                  className={`h-full w-full origin-left rounded-full ${filled ? meta.toneClass : 'bg-transparent'}`}
                  style={{
                    transform: filled ? 'scaleX(1)' : 'scaleX(0)',
                    transition: reduced ? 'none' : 'transform 220ms var(--ease-out), background-color 180ms',
                  }}
                />
              </div>
            )
          })}
        </div>

        <span className={`text-[11px] font-semibold tabular-nums ${meta.textClass}`}>
          {password ? meta.label : `${metCount}/${PASSWORD_RULES.length}`}
        </span>
      </div>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 list-none m-0 p-0">
        {results.map((item) => (
          <li
            key={item.id}
            data-met={item.met ? 'true' : 'false'}
            className={`flex items-center gap-1.5 text-xs transition-colors duration-150 ${
              item.met ? 'text-sage-dark font-medium' : 'text-slate'
            }`}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
              {item.met ? (
                <path
                  d="M3.2 8.4l3.1 3.1 6.5-6.8"
                  pathLength={1}
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{
                    strokeDasharray: 1,
                    strokeDashoffset: 0,
                    animation: reduced ? 'none' : 'gm-check-draw 260ms var(--ease-out) both',
                  }}
                />
              ) : (
                <circle cx="8" cy="8" r="2.2" fill="currentColor" opacity="0.45" />
              )}
            </svg>
            <span>{item.label}</span>
          </li>
        ))}
      </ul>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </div>
  )
}
