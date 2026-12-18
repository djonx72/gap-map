/**
 * JoinClassModal — native <Dialog>-backed modal for students to join a class using a code.
 * Shows a drawn SVG check on success and triggers onJoinSuccess so the class list refreshes.
 */
import { useState, useEffect, useRef } from 'react'
import Dialog from '../feedback/Dialog.jsx'
import Button from '../common/Button.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import { joinClass } from '../../services/classApi.js'

export default function JoinClassModal({ isOpen, onClose, onJoinSuccess, preselectedClass }) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const inputRef = useRef(null)
  const closeTimerRef = useRef(null)

  useEffect(() => {
    if (isOpen) {
      setCode('')
      setError('')
      setSuccessMsg('')
      setTimeout(() => inputRef.current?.focus(), 40)
    }
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    }
  }, [isOpen])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!code.trim()) {
      setError('Please enter a class code.')
      return
    }

    setError('')
    setSuccessMsg('')
    setLoading(true)

    try {
      const response = await joinClass({ class_code: code })

      setSuccessMsg(`You've joined ${response.class.name}`)

      if (onJoinSuccess) {
        onJoinSuccess(response.class.name)
      }

      closeTimerRef.current = setTimeout(() => {
        onClose()
      }, 1100)
    } catch (err) {
      setError(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={isOpen}
      title="Join a class"
      onClose={onClose}
      disableClose={loading}
      maxWidthClass="max-w-md"
    >
      <p className="text-sm -mt-2 text-slate">
        {preselectedClass
          ? `Enter the class code to join ${preselectedClass}.`
          : 'Enter the class code your teacher gave you.'}
      </p>

      {error && <ErrorBanner>{error}</ErrorBanner>}

      {successMsg && (
        <div
          className="px-4 py-3 rounded-lg text-sm font-medium bg-sage-light text-sage-dark border border-sage-border flex items-center gap-2.5"
          role="status"
          aria-live="polite"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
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
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <div>
          <label htmlFor="join-code-input" className="block text-sm font-medium mb-1.5 text-charcoal">
            Class code
          </label>
          <input
            ref={inputRef}
            id="join-code-input"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="e.g. X7K2P9"
            className="w-full px-4 py-2.5 rounded-lg border border-border-input bg-white text-ink outline-none transition-[border-color,box-shadow] duration-150 focus:border-amber"
            disabled={loading || !!successMsg}
            required
          />
        </div>

        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={loading || !!successMsg}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={loading}
            status={successMsg ? 'success' : 'idle'}
            disabled={!!successMsg}
          >
            {loading ? 'Joining...' : 'Join class'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
