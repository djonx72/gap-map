import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ToastContext } from './toastContext.js'

const MAX_TOASTS = 3
const DEFAULT_DURATION = 4000

const VARIANT_STYLES = {
  success: 'bg-sage-light text-sage-dark border-sage-border',
  error: 'bg-brick-light text-brick border-brick/30',
  info: 'bg-surface text-ink border-border',
}

const ACCENT_STYLES = {
  success: 'bg-sage',
  error: 'bg-brick',
  info: 'bg-amber',
}

let toastSeq = 0

function ToastItem({ item, onDismiss }) {
  const duration = item.duration ?? DEFAULT_DURATION
  const remainingRef = useRef(duration)
  const startedAtRef = useRef(null)
  const timerRef = useRef(null)
  const pausedRef = useRef(false)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const startTimer = useCallback(() => {
    if (duration <= 0 || pausedRef.current) return
    clearTimer()
    startedAtRef.current = Date.now()
    timerRef.current = setTimeout(() => {
      onDismiss(item.id)
    }, Math.max(0, remainingRef.current))
  }, [duration, clearTimer, onDismiss, item.id])

  const pauseTimer = useCallback(() => {
    if (pausedRef.current || duration <= 0) return
    pausedRef.current = true
    if (startedAtRef.current !== null) {
      const elapsed = Date.now() - startedAtRef.current
      remainingRef.current = Math.max(0, remainingRef.current - elapsed)
      startedAtRef.current = null
    }
    clearTimer()
  }, [duration, clearTimer])

  const resumeTimer = useCallback(() => {
    if (!pausedRef.current) return
    pausedRef.current = false
    startTimer()
  }, [startTimer])

  useEffect(() => {
    startTimer()
    return clearTimer
  }, [startTimer, clearTimer])

  const variant = VARIANT_STYLES[item.variant] ? item.variant : 'info'

  return (
    <div
      role="status"
      data-variant={variant}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      onFocus={pauseTimer}
      onBlur={resumeTimer}
      className={`gm-toast pointer-events-auto relative flex items-start gap-3 w-80 max-w-[calc(100vw-2rem)] rounded-xl border px-4 py-3 shadow-md ${VARIANT_STYLES[variant]}`}
      style={{ boxShadow: 'var(--shadow-md)' }}
    >
      <span
        aria-hidden="true"
        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${ACCENT_STYLES[variant]}`}
      />
      <div className="min-w-0 flex-1 text-sm">
        {item.title && <p className="font-semibold leading-snug">{item.title}</p>}
        {item.description && (
          <p className="mt-0.5 text-xs leading-relaxed opacity-90">{item.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss notification"
        className="press -mr-1 -mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-70 hover:opacity-100 cursor-pointer"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M4 4l8 8M12 4l-8 8"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  )
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const clear = useCallback(() => {
    setToasts([])
  }, [])

  const push = useCallback((input) => {
    const opts = typeof input === 'string' ? { title: input } : input || {}
    const id = `toast-${++toastSeq}`
    const next = {
      id,
      title: opts.title ?? '',
      description: opts.description ?? '',
      variant: opts.variant ?? 'info',
      duration: opts.duration ?? DEFAULT_DURATION,
    }
    setToasts((prev) => {
      const updated = [...prev, next]
      return updated.length > MAX_TOASTS ? updated.slice(updated.length - MAX_TOASTS) : updated
    })
    return id
  }, [])

  const api = useMemo(() => {
    const fn = (opts) => push(opts)
    fn.success = (title, opts = {}) => push({ ...opts, title, variant: 'success' })
    fn.error = (title, opts = {}) => push({ ...opts, title, variant: 'error' })
    fn.info = (title, opts = {}) => push({ ...opts, title, variant: 'info' })
    fn.dismiss = dismiss
    fn.clear = clear
    return { toast: fn, dismiss, clear }
  }, [push, dismiss, clear])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions removals"
        data-testid="toast-region"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2 items-end"
      >
        {toasts.map((item) => (
          <ToastItem key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}
