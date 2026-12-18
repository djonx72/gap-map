import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

/**
 * AnimatedTabs — segmented tablist or radiogroup with a GPU-composited sliding
 * indicator (`translateX` + `scaleX`), ResizeObserver + font-load tracking,
 * roving tabindex, and full arrow-key navigation.
 *
 * Uses a full-container-width indicator base scaled by `btnWidth / containerWidth`
 * so fractional devicePixelRatio (e.g. 125% Windows scaling) never truncates wide tabs.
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
  const [indicator, setIndicator] = useState({ x: 0, scaleX: 0, ready: false })

  const isTabs = mode === 'tabs'
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.id === value)
  )

  const measure = useCallback(() => {
    const container = containerRef.current
    const activeOpt = options[activeIndex]
    const btn = activeOpt ? buttonRefs.current.get(activeOpt.id) : null
    if (!container || !btn) return

    const containerRect = container.getBoundingClientRect()
    const btnRect = btn.getBoundingClientRect()
    const containerWidth = containerRect.width || container.offsetWidth
    const btnWidth = btnRect.width || btn.offsetWidth

    if (containerWidth > 0 && btnWidth > 0) {
      const x = btnRect.left - containerRect.left + container.scrollLeft
      setIndicator({
        x,
        scaleX: btnWidth / containerWidth,
        ready: true,
      })
      hasMeasuredRef.current = true
    }
  }, [options, activeIndex])

  useLayoutEffect(() => {
    measure()
  }, [measure])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        measure()
      })
      ro.observe(container)
      for (const btn of buttonRefs.current.values()) {
        if (btn) ro.observe(btn)
      }
    }

    let cancelled = false
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure()
      })
    }

    window.addEventListener('resize', measure, { passive: true })

    return () => {
      cancelled = true
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure, options])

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
          className="pointer-events-none absolute top-1 bottom-1 left-0 right-0 z-0 rounded-md bg-ink"
          style={{
            boxShadow: 'var(--shadow-sm)',
            transformOrigin: 'left center',
            transform: `translateX(${indicator.x}px) scaleX(${indicator.scaleX})`,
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
