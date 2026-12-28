/**
 * CreateClassPage — single-purpose form page for creating a new class.
 */
import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import FormField from '../components/auth/FormField.jsx'
import Button from '../components/common/Button.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import GapMapLogo from '../components/common/GapMapLogo.jsx'
import { useToast } from '../components/feedback/index.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { createClass } from '../services/classApi.js'

const SUBJECT_SUGGESTIONS = [
  'English Language',
  'Religious and Moral Education',
  'Social Studies',
  'Computing',
  'Creative Arts',
  'Career Technology',
  'French',
  'Ghanaian Language',
  'Mathematics',
  'Maths',
  'Core Mathematics',
  'Integrated Science',
  'Science',
  'General Science',
]

const CLASS_LEVELS = [
  ...Array.from({ length: 6 }, (_, index) => ({ value: `primary_${index + 1}`, label: `Primary ${index + 1}` })),
  ...Array.from({ length: 3 }, (_, index) => ({ value: `jhs_${index + 1}`, label: `JHS ${index + 1}` })),
]

export default function CreateClassPage() {
  useDocumentTitle('Create class')
  const navigate = useNavigate()
  const { toast } = useToast()

  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [classLevel, setClassLevel] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (!name.trim() || !subject.trim()) {
      setError('Both class name and subject are required.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const newClass = await createClass({
        name: name.trim(),
        subject: subject.trim(),
        class_level: classLevel,
      })

      toast.success('Class created', { description: `${newClass.name} is ready for students.` })
      navigate(`/class/${newClass.id}`)
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-paper">
      <div className="w-full max-w-md bg-surface rounded-2xl shadow-sm border border-border p-8">
        <div className="mb-8 text-center">
          <div className="flex justify-center mb-6">
            <GapMapLogo size="md" />
          </div>
          <h1 className="font-display text-2xl font-semibold mb-2 text-ink">
            Create a new class
          </h1>
          <p className="text-sm text-slate">
            Set up a space for your students to join.
          </p>
        </div>

        {error && <ErrorBanner className="mb-6">{error}</ErrorBanner>}

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <FormField
            id="class-name"
            label="Class Name"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. JHS 2A Mathematics"
            required
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="class-level" className="text-sm font-medium text-charcoal">Class level</label>
            <select
              id="class-level"
              value={classLevel}
              onChange={(event) => setClassLevel(event.target.value)}
              required
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-border-input bg-surface text-charcoal outline-none focus:border-amber"
            >
              <option value="">Choose a level</option>
              {CLASS_LEVELS.map((level) => <option key={level.value} value={level.value}>{level.label}</option>)}
            </select>
          </div>

          <FormField
            id="class-subject"
            label="Subject"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="e.g. Mathematics"
            list="subject-suggestions"
            helperText="Any subject can use quizzes and topic insights. Concept maps add concept-level tracing where available."
            required
          />
          <datalist id="subject-suggestions">
            {SUBJECT_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>

          <div className="pt-2">
            <Button type="submit" loading={loading} className="w-full">
              {loading ? 'Creating...' : 'Create class'}
            </Button>
          </div>
        </form>

        <div className="mt-6 text-center">
          <Link
            to="/teacher-dashboard"
            className="link-slide text-sm font-medium text-slate hover:text-charcoal transition-colors duration-150"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  )
}
