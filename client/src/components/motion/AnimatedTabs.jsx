import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

/**
 * AnimatedTabs — segmented tablist or radiogroup with a GPU-composited sliding
 * indicator (`translateX` + `scaleX` from a 1px base), ResizeObserver tracking,
 * roving tabindex, and full arrow-key navigation.
 *
 * Props:
 * - options: Array<{ id: string, label: string, icon?: React.ReactNode, buttonId?: string, panelId?: string }>
 * - value: string
 * - onChange: (id: string) => void
 * - ariaLabel: string
 * - mode?: 'tabs' | 'radio' (default: 'tabs')
 * - disabled?: boolean
 * - size?: 'sm' | 'md'
 * - fullWidth?: boolean
 * - className?: string
 */
export default function AnimatedTabs({
  options = [],
  value,
  onChange,
  ariaLabel,
  mode = 'tabs',
  disabled = false,
  size = 'sm',
  fullWidth = false,
  className = '',
}) {
  const reduced = useReducedMotion()
  const containerRef = useRef(null)
  const buttonRefs = useRef(new Map())
  const hasMeasuredRef = useRef(false)
  const [indicator, setIndicator] = useState({ x: 0, width: 0, ready: false })

  const isTabs = mode === 'tabs'
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.id === value)
  )

  const measure = useCallback(() => {
    const activeOpt = options[activeIndex]
    const btn = activeOpt ? buttonRefs.current.get(activeOpt.id) : null
    if (!btn) return

    const width = btn.offsetWidth
    const x = btn.offsetLeft
    if (width > 0) {
      setIndicator({ x, width, ready: true })
      hasMeasuredRef.current = true
    }
  }, [options, activeIndex])

  useLayoutEffect(() => {
    measure()
  }, [measure])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return undefined

    const observer = new ResizeObserver(() => {
      measure()
    })
    observer.observe(container)
    const activeOpt = options[activeIndex]
    const activeBtn = activeOpt ? buttonRefs.current.get(activeOpt.id) : null
    if (activeBtn) observer.observe(activeBtn)

    return () => observer.disconnect()
  }, [measure, options, activeIndex])

  const handleKeyDown = (e, idx) => {
    if (disabled || options.length === 0) return

    let nextIdx = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % options.length
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + options.length) % options.length
    } else if (e.key === 'Home') {
      nextIdx = 0
    } else if (e.key === 'End') {
      nextIdx = options.length - 1
    }

    if (nextIdx !== null) {
      e.preventDefault()
      const nextOpt = options[nextIdx]
      if (nextOpt) {
        buttonRefs.current.get(nextOpt.id)?.focus()
        if (nextOpt.id !== value) {
          onChange?.(nextOpt.id)
        }
      }
    }
  }

  const paddingClass = size === 'md' ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'

  return (
    <div
      ref={containerRef}
      role={isTabs ? 'tablist' : 'radiogroup'}
      aria-label={ariaLabel}
      className={`relative ${fullWidth ? 'flex w-full overflow-x-auto' : 'inline-flex'} rounded-lg p-1 bg-control-bg ${className}`.trim()}
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          data-testid="animated-tabs-indicator"
          className="pointer-events-none absolute top-1 bottom-1 left-0 z-0 rounded-md bg-ink"
          style={{
            width: '1px',
            boxShadow: 'var(--shadow-sm)',
            transformOrigin: 'left center',
            transform: `translateX(${indicator.x}px) scaleX(${indicator.width})`,
            transition:
              reduced || !hasMeasuredRef.current
                ? 'none'
                : 'transform var(--dur-base) var(--ease-out)',
          }}
        />
      )}

      {options.map((opt, idx) => {
        const selected = opt.id === value
        const isTabStop = idx === activeIndex && !disabled

        return (
          <button
            key={opt.id}
            ref={(el) => {
              if (el) buttonRefs.current.set(opt.id, el)
              else buttonRefs.current.delete(opt.id)
            }}
            id={opt.buttonId}
            type="button"
            role={isTabs ? 'tab' : 'radio'}
            aria-selected={isTabs ? selected : undefined}
            aria-checked={isTabs ? undefined : selected}
            aria-controls={isTabs ? opt.panelId : undefined}
            tabIndex={isTabStop ? 0 : -1}
            disabled={disabled}
            onClick={() => {
              if (!disabled && opt.id !== value) {
                onChange?.(opt.id)
              }
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`relative z-10 ${fullWidth ? 'flex-1 min-w-0' : ''} inline-flex items-center justify-center gap-2 ${paddingClass} rounded-md font-medium whitespace-nowrap cursor-pointer disabled:cursor-default transition-colors duration-150 ${
              selected
                ? indicator.ready
                  ? 'text-paper'
                  : 'bg-ink text-paper shadow-sm'
                : 'bg-transparent text-slate hover:text-charcoal'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
