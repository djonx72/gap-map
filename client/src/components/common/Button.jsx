/**
 * Button — general-purpose button using GapMap Tailwind theme tokens.
 *
 * Props:
 *  - children: button label
 *  - loading: boolean — locks measured width, shows a spinner, and disables interaction
 *  - status: 'idle' | 'success' — when 'success', shows a drawn check for up to 700ms
 *  - disabled: boolean — disables interaction
 *  - type: 'button' | 'submit' (default: 'button')
 *  - onClick: optional click handler
 *  - variant: 'primary' (default, amber) | 'secondary' (ink border/text) | 'danger' (brick)
 *  - className: optional additional classes
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Spinner from './Spinner.jsx'

const SUCCESS_HOLD_MS = 700

export default function Button({
  children,
  loading = false,
  status = 'idle',
  disabled = false,
  type = 'button',
  onClick,
  variant = 'primary',
  className = '',
  style,
  ...rest
}) {
  const btnRef = useRef(null)
  const measuredWidthRef = useRef(null)
  const [lockedWidth, setLockedWidth] = useState(null)
  const [showSuccess, setShowSuccess] = useState(status === 'success')

  useLayoutEffect(() => {
    const el = btnRef.current
    if (!el) return
    if (loading) {
      const width = measuredWidthRef.current || Math.ceil(el.getBoundingClientRect().width)
      if (width > 0) {
        setLockedWidth(width)
      }
    } else {
      const width = Math.ceil(el.getBoundingClientRect().width)
      if (width > 0) {
        measuredWidthRef.current = width
      }
      setLockedWidth(null)
    }
  }, [loading])

  useEffect(() => {
    if (status !== 'success') {
      setShowSuccess(false)
      return undefined
    }
    setShowSuccess(true)
    const timer = setTimeout(() => {
      setShowSuccess(false)
    }, SUCCESS_HOLD_MS)
    return () => clearTimeout(timer)
  }, [status])

  const isPrimary = variant === 'primary'
  const isDanger = variant === 'danger'
  const isDisabled = loading || disabled

  const variantClasses = isPrimary
    ? 'bg-amber text-white hover:bg-amber-hover disabled:bg-amber-hover border-0'
    : isDanger
      ? 'bg-brick text-white hover:opacity-90 disabled:opacity-60 border-0'
      : 'bg-transparent text-ink border border-ink hover:bg-ink hover:text-white disabled:hover:bg-transparent disabled:hover:text-ink'

  return (
    <button
      ref={btnRef}
      type={type}
      onClick={onClick}
      disabled={isDisabled}
      aria-busy={loading}
      data-surface={isPrimary ? 'amber' : undefined}
      style={{
        ...(lockedWidth ? { minWidth: `${lockedWidth}px` } : null),
        ...style,
      }}
      className={`press flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold transition-[background-color,color,border-color,opacity,transform] duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-85 ${variantClasses} ${className}`}
      {...rest}
    >
      {loading ? (
        <Spinner color={isPrimary || isDanger ? 'white' : 'ink'} />
      ) : showSuccess ? (
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          data-testid="button-success-check"
        >
          <path
            d="M3.2 8.4l3.1 3.1 6.5-6.8"
            pathLength={1}
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="gm-check-path"
          />
        </svg>
      ) : null}
      {children}
    </button>
  )
}
