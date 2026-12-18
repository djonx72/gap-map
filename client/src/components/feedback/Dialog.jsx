import { useEffect, useId, useRef } from 'react'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let openDialogCount = 0
let savedBodyOverflow = ''

function lockScroll() {
  if (typeof document === 'undefined') return
  if (openDialogCount === 0) {
    savedBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  openDialogCount += 1
}

function unlockScroll() {
  if (typeof document === 'undefined') return
  openDialogCount = Math.max(0, openDialogCount - 1)
  if (openDialogCount === 0) {
    document.body.style.overflow = savedBodyOverflow
  }
}

/**
 * Dialog — accessible modal built on native `<dialog>` with `showModal()`.
 *
 * Features:
 * - Built-in top-layer focus trap (with jsdom fallback)
 * - Escape & backdrop click dismissal (gated by `disableClose`)
 * - Restores focus to the triggering element on close
 * - Reference-counted body scroll lock
 * - Enter/exit animation via `@starting-style` + `allow-discrete`
 * - `variant="modal"` (default) or `variant="sheet"` (mobile/side panel)
 */
export default function Dialog({
  open,
  title,
  onClose,
  disableClose = false,
  variant = 'modal',
  maxWidthClass = 'max-w-lg',
  showCloseButton = false,
  children,
}) {
  const titleId = useId()
  const dialogRef = useRef(null)
  const panelRef = useRef(null)
  const triggerRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined

    if (!open) {
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close()
        else dialog.removeAttribute('open')
      }
      return undefined
    }

    triggerRef.current = document.activeElement
    lockScroll()

    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        try {
          dialog.showModal()
        } catch {
          dialog.setAttribute('open', '')
        }
      } else {
        dialog.setAttribute('open', '')
      }
    }

    // Focus first focusable element inside the dialog panel
    const panel = panelRef.current || dialog
    const focusables = panel.querySelectorAll(FOCUSABLE_SELECTOR)
    if (focusables.length > 0) {
      focusables[0].focus()
    } else {
      panel.focus()
    }

    const handleCancel = (e) => {
      e.preventDefault()
      if (!disableClose && typeof onCloseRef.current === 'function') {
        onCloseRef.current()
      }
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!disableClose && typeof onCloseRef.current === 'function') {
          onCloseRef.current()
        }
        return
      }

      if (e.key === 'Tab') {
        const items = [...panel.querySelectorAll(FOCUSABLE_SELECTOR)]
        if (items.length === 0) {
          e.preventDefault()
          return
        }
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            e.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    dialog.addEventListener('cancel', handleCancel)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      dialog.removeEventListener('cancel', handleCancel)
      document.removeEventListener('keydown', handleKeyDown)
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close()
        else dialog.removeAttribute('open')
      }
      unlockScroll()
      if (triggerRef.current && typeof triggerRef.current.focus === 'function') {
        triggerRef.current.focus()
      }
    }
  }, [open, disableClose])

  const isSheet = variant === 'sheet'

  return (
    <dialog
      ref={dialogRef}
      data-variant={variant}
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      onClick={(e) => {
        if (e.target === dialogRef.current && !disableClose && onClose) {
          onClose()
        }
      }}
      className={`gm-dialog w-full ${isSheet ? '' : maxWidthClass}`}
    >
      {open && (
        <div
          ref={panelRef}
          tabIndex={-1}
          className={
            isSheet
              ? 'h-full w-full bg-surface border-l border-border p-6 flex flex-col gap-5 overflow-y-auto outline-none'
              : 'w-full rounded-2xl border border-border bg-surface p-6 flex flex-col gap-5 max-h-[90vh] overflow-y-auto outline-none'
          }
          style={{ boxShadow: 'var(--shadow-lg)' }}
        >
          {(title || showCloseButton) && (
            <div className="flex items-start justify-between gap-4">
              {title && (
                <h2 id={titleId} className="font-display text-xl font-semibold text-ink">
                  {title}
                </h2>
              )}
              {showCloseButton && (
                <button
                  type="button"
                  onClick={() => !disableClose && onClose?.()}
                  disabled={disableClose}
                  aria-label="Close dialog"
                  className="press -mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate hover:text-ink cursor-pointer disabled:opacity-50"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M4 4l8 8M12 4l-8 8"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              )}
            </div>
          )}
          {children}
        </div>
      )}
    </dialog>
  )
}
