/**
 * ConfirmDialog — accessible destructive confirmation modal.
 * Uses brick-red styling ONLY on the final confirm button (`variant="danger"`).
 * Optionally gates confirmation on typing an exact confirmation string.
 */
import { useState, useEffect, useId } from 'react'
import Modal from './Modal.jsx'
import Button from './Button.jsx'
import ErrorBanner from './ErrorBanner.jsx'

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  requireTypedText = null,
  typedInputLabel = null,
  loading = false,
  error = null,
  onConfirm,
  onCancel,
}) {
  const [typedValue, setTypedValue] = useState('')
  const inputId = useId()

  useEffect(() => {
    if (open) {
      setTypedValue('')
    }
  }, [open])

  const requiresMatch = typeof requireTypedText === 'string' && requireTypedText.length > 0
  const isMatched = !requiresMatch || typedValue === requireTypedText

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!isMatched || loading) return
    onConfirm?.()
  }

  return (
    <Modal open={open} title={title} onClose={onCancel} disableClose={loading}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {description && (
          <p className="text-sm leading-relaxed text-charcoal">
            {description}
          </p>
        )}

        {requiresMatch && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-xs font-medium text-charcoal">
              {typedInputLabel || `Type "${requireTypedText}" to confirm`}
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
            onClick={onCancel}
            disabled={loading}
            className="py-2 px-4 text-xs"
          >
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant="danger"
            loading={loading}
            disabled={!isMatched}
            className="py-2 px-4 text-xs"
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
