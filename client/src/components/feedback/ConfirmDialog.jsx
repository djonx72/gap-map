import { useEffect, useId, useState } from 'react'
import Dialog from './Dialog.jsx'
import Button from '../common/Button.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'

/**
 * ConfirmDialog — confirmation preset built on native <Dialog>.
 * Uses brick tokens ONLY on the final confirm button when `destructive` is true.
 * Supports optional typed confirmation string (`confirmText` or `requireTypedText`).
 */
export default function ConfirmDialog({
  open,
  title,
  body,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmText = null,
  requireTypedText = null,
  typedInputLabel = null,
  destructive = true,
  loading = false,
  error = null,
  onConfirm,
  onCancel,
  onClose,
}) {
  const [typedValue, setTypedValue] = useState('')
  const inputId = useId()
  const handleClose = onCancel || onClose

  useEffect(() => {
    if (open) {
      setTypedValue('')
    }
  }, [open])

  const expectedText = confirmText ?? requireTypedText
  const requiresMatch = typeof expectedText === 'string' && expectedText.length > 0
  const isMatched = !requiresMatch || typedValue === expectedText
  const content = body ?? description

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!isMatched || loading) return
    onConfirm?.()
  }

  return (
    <Dialog open={open} title={title} onClose={handleClose} disableClose={loading}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {content && (
          <p className="text-sm leading-relaxed text-charcoal">
            {content}
          </p>
        )}

        {requiresMatch && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-xs font-medium text-charcoal">
              {typedInputLabel || `Type "${expectedText}" to confirm`}
            </label>
            <input
              id={inputId}
              type="text"
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              autoComplete="off"
              className="w-full px-3.5 py-2.5 rounded-lg border border-border-input bg-white text-sm text-charcoal outline-none focus:border-amber"
            />
          </div>
        )}

        {error && <ErrorBanner>{error}</ErrorBanner>}

        <div className="flex items-center justify-end gap-3 pt-1">
          <Button
            variant="secondary"
            onClick={handleClose}
            disabled={loading}
            className="py-2 px-4 text-xs"
          >
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={destructive ? 'danger' : 'primary'}
            loading={loading}
            disabled={!isMatched}
            className="py-2 px-4 text-xs"
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
