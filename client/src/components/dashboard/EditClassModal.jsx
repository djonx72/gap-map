/**
 * EditClassModal — modal form for editing a class's name and subject.
 * When the server rejects a subject change with 409 (submissions exist),
 * disables the subject field with a muted reason while keeping name editable.
 */
import { useState, useEffect } from 'react'
import Modal from '../common/Modal.jsx'
import Button from '../common/Button.jsx'
import ErrorBanner from '../common/ErrorBanner.jsx'
import FormField from '../auth/FormField.jsx'

const SUBJECT_SUGGESTIONS = [
  'Mathematics',
  'Core Mathematics',
  'Maths',
  'Integrated Science',
  'General Science',
  'Science',
]

export default function EditClassModal({
  open,
  classData,
  onSave,
  onClose,
}) {
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [subjectLockedReason, setSubjectLockedReason] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (open && classData) {
      setName(classData.name || '')
      setSubject(classData.subject || '')
      setSubjectLockedReason(null)
      setError(null)
    }
  }, [open, classData])

  const handleSubmit = async (e) => {
    e.preventDefault()
    const trimmedName = name.trim()
    const trimmedSubject = subject.trim()

    if (!trimmedName) {
      setError('Class name cannot be empty.')
      return
    }
    if (!subjectLockedReason && !trimmedSubject) {
      setError('Subject cannot be empty.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const payload = { name: trimmedName }
      if (!subjectLockedReason && trimmedSubject !== classData?.subject) {
        payload.subject = trimmedSubject
      }
      await onSave(payload)
      onClose()
    } catch (err) {
      if (err?.status === 409) {
        setSubjectLockedReason(
          err.message || "The subject can't change once students have submitted answers."
        )
        setSubject(classData?.subject || '')
        setError(null)
      } else {
        setError(err?.message || 'Could not update the class right now.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} title="Edit class" onClose={onClose} disableClose={saving}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <FormField
          id="edit-class-name"
          label="Class name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          disabled={saving}
        />

        <div className="flex flex-col gap-1">
          <FormField
            id="edit-class-subject"
            label="Subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            list="edit-class-subject-suggestions"
            required
            disabled={saving || Boolean(subjectLockedReason)}
          />
          <datalist id="edit-class-subject-suggestions">
            {SUBJECT_SUGGESTIONS.map((opt) => (
              <option key={opt} value={opt} />
            ))}
          </datalist>
          {subjectLockedReason && (
            <p className="text-xs text-slate">
              {subjectLockedReason}
            </p>
          )}
        </div>

        {error && <ErrorBanner>{error}</ErrorBanner>}

        <div className="flex items-center justify-end gap-3 pt-1">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={saving}
            className="py-2 px-4 text-xs"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            loading={saving}
            className="py-2 px-4 text-xs"
          >
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  )
}
