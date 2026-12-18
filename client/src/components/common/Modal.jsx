/**
 * Modal — accessible dialog container that traps keyboard focus, closes on Escape,
 * focuses its first interactive control on open, and restores focus on close.
 */
import { useEffect, useRef, useId } from 'react'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Modal({
  open,
  title,
  onClose,
  disableClose = false,
  maxWidthClass = 'max-w-lg',
  children,
}) {
  const titleId = useId()
  const dialogRef = useRef(null)
  const previousFocusRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return undefined

    previousFocusRef.current = document.activeElement
    const dialogEl = dialogRef.current

    // Focus first focusable control inside the dialog
    const focusFirst = () => {
      if (!dialogEl) return
      const focusables = dialogEl.querySelectorAll(FOCUSABLE_SELECTOR)
      if (focusables.length > 0) {
        focusables[0].focus()
      } else {
        dialogEl.focus()
      }
    }
    focusFirst()

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!disableClose && typeof onCloseRef.current === 'function') {
          e.preventDefault()
          onCloseRef.current()
        }
        return
      }

      if (e.key === 'Tab' && dialogEl) {
        const focusables = [...dialogEl.querySelectorAll(FOCUSABLE_SELECTOR)]
        if (focusables.length === 0) {
          e.preventDefault()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogEl.contains(document.activeElement)) {
            e.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !dialogEl.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus()
      }
    }
  }, [open, disableClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4 py-6 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !disableClose && onClose) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${maxWidthClass} rounded-2xl border border-border bg-surface p-6 shadow-lg flex flex-col gap-5 max-h-[90vh] overflow-y-auto outline-none`}
      >
        <h2 id={titleId} className="font-display text-xl font-semibold text-ink">
          {title}
        </h2>
        {children}
      </div>
    </div>
  )
}
