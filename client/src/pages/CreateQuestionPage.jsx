/**
 * CreateQuestionPage — dynamic form for creating diagnostic questions.
 */
import { useState, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import FormField from '../components/auth/FormField.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import SegmentedControl from '../components/common/SegmentedControl.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { getClassById } from '../services/classApi.js'
import { createQuestion } from '../services/questionApi.js'

const TYPE_OPTIONS = [
  { id: 'mcq', label: 'MCQ' },
  { id: 'short', label: 'Short Answer' },
  { id: 'long', label: 'Long Answer' },
  { id: 'math', label: 'Math Workings' },
]

const DIFF_OPTIONS = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
]

const TEXTAREA_CLASSES =
  'w-full px-3.5 py-2.5 text-sm rounded-lg border border-border-input bg-surface text-charcoal transition-colors duration-150 outline-none focus:border-amber resize-y'

export default function CreateQuestionPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  const loadClass = useCallback(() => getClassById({ classId: id }), [id])
  const { data: classData, loading: classLoading } = useAsync(loadClass)

  const [type, setType] = useState('mcq')
  const [difficulty, setDifficulty] = useState('medium')
  const [topic, setTopic] = useState('')
  const [content, setContent] = useState('')

  const [mcqOptions, setMcqOptions] = useState({ A: '', B: '', C: '', D: '' })
  const [correctAnswerId, setCorrectAnswerId] = useState('A')
  const [expectedAnswer, setExpectedAnswer] = useState('')
  const [explanation, setExplanation] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    if (!topic.trim()) return setError('Topic is required.')
    if (!content.trim()) return setError('Question content is required.')

    if (type === 'mcq') {
      if (!mcqOptions.A.trim() || !mcqOptions.B.trim() || !mcqOptions.C.trim() || !mcqOptions.D.trim()) {
        return setError('All 4 MCQ options must be provided.')
      }
    } else if (!expectedAnswer.trim()) {
      return setError('Expected answer / model solution is required.')
    }

    setLoading(true)

    try {
      const mappedCorrectAnswer = type === 'mcq' ? mcqOptions[correctAnswerId] : expectedAnswer
      const mappedOptions =
        type === 'mcq'
          ? [mcqOptions.A, mcqOptions.B, mcqOptions.C, mcqOptions.D]
          : undefined

      await createQuestion({
        class_id: id,
        topic: topic.trim(),
        type,
        difficulty,
        content: content.trim(),
        correct_answer: mappedCorrectAnswer.trim(),
        options: mappedOptions,
        explanation: explanation.trim() || undefined,
      })

      setLoading(false)
      navigate(`/class/${id}`)
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <header className="px-6 py-4 flex items-center border-b border-border bg-surface">
        <BackLink to={`/class/${id}`}>Back to Class</BackLink>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-6 py-8 md:py-12">
        <div className="mb-8">
          <h1 className="font-display text-2xl font-semibold mb-2 text-ink">
            Add a question
          </h1>
          <div className="flex items-center gap-2 text-sm text-slate">
            Adding to:{' '}
            {classLoading ? (
              <SkeletonBlock width="150px" height="20px" />
            ) : (
              <span className="font-medium text-charcoal">
                {classData?.name ?? 'Unknown Class'}
              </span>
            )}
          </div>
        </div>

        {error && <ErrorBanner className="mb-6">{error}</ErrorBanner>}

        <form onSubmit={handleSubmit} className="bg-surface p-6 md:p-8 rounded-2xl border border-border">
          <fieldset className="border-0 m-0 p-0 mb-5">
            <legend className="block text-sm font-medium mb-2 text-charcoal">
              Question Type
            </legend>
            <SegmentedControl
              options={TYPE_OPTIONS}
              value={type}
              onChange={setType}
              ariaLabel="Question Type"
              size="md"
              fullWidth
            />
          </fieldset>

          <fieldset className="border-0 m-0 p-0 mb-5">
            <legend className="block text-sm font-medium mb-2 text-charcoal">
              Difficulty
            </legend>
            <SegmentedControl
              options={DIFF_OPTIONS}
              value={difficulty}
              onChange={setDifficulty}
              ariaLabel="Difficulty"
              size="md"
              fullWidth
            />
          </fieldset>

          <div className="mb-5">
            <FormField
              id="topic"
              label="Topic"
              value={topic}
              onChange={e => setTopic(e.target.value)}
              placeholder="e.g. Fractions"
              required
            />
          </div>

          <div className="mb-5 flex flex-col gap-1.5">
            <label htmlFor="content" className="block text-sm font-medium text-charcoal">
              Question Content
            </label>
            <textarea
              id="content"
              value={content}
              onChange={e => setContent(e.target.value)}
              className={`${TEXTAREA_CLASSES} min-h-[100px]`}
              required
            />
          </div>

          <div className="mb-8 pt-4 border-t border-border">
            {type === 'mcq' && (
              <div className="flex flex-col gap-4">
                <h3 className="text-sm font-medium text-charcoal">Options</h3>
                {['A', 'B', 'C', 'D'].map(letter => (
                  <FormField
                    key={letter}
                    id={`option-${letter}`}
                    label={`Option ${letter}`}
                    value={mcqOptions[letter]}
                    onChange={e => setMcqOptions({ ...mcqOptions, [letter]: e.target.value })}
                    required
                  />
                ))}
                <div className="mt-2 flex flex-col gap-1.5">
                  <label htmlFor="correct-answer" className="block text-sm font-medium text-charcoal">
                    Correct Answer
                  </label>
                  <select
                    id="correct-answer"
                    value={correctAnswerId}
                    onChange={e => setCorrectAnswerId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-border-input bg-surface text-charcoal transition-colors duration-150 outline-none focus:border-amber"
                  >
                    {['A', 'B', 'C', 'D'].map(letter => (
                      <option key={letter} value={letter}>
                        Option {letter} {mcqOptions[letter] ? `— ${mcqOptions[letter]}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {type === 'short' && (
              <FormField
                id="expected-answer"
                label="Expected Answer"
                value={expectedAnswer}
                onChange={e => setExpectedAnswer(e.target.value)}
                placeholder="e.g. 42"
                required
              />
            )}

            {type === 'long' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="expected-answer" className="block text-sm font-medium text-charcoal">
                  Model Answer
                </label>
                <textarea
                  id="expected-answer"
                  value={expectedAnswer}
                  onChange={e => setExpectedAnswer(e.target.value)}
                  className={`${TEXTAREA_CLASSES} min-h-[150px]`}
                  required
                />
              </div>
            )}

            {type === 'math' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="expected-answer" className="block text-sm font-medium text-charcoal">
                  Full worked solution
                </label>
                <textarea
                  id="expected-answer"
                  value={expectedAnswer}
                  onChange={e => setExpectedAnswer(e.target.value)}
                  className={`${TEXTAREA_CLASSES} min-h-[150px]`}
                  required
                />
                <p className="text-xs mt-1 text-slate">
                  Write each step on its own line — the AI will compare the student&apos;s steps against yours.
                </p>
              </div>
            )}
          </div>

          <div className="mb-8 flex flex-col gap-1.5">
            <label htmlFor="explanation" className="block text-sm font-medium text-charcoal">
              Explanation <span className="text-slate font-normal">(optional)</span>
            </label>
            <textarea
              id="explanation"
              value={explanation}
              onChange={e => setExplanation(e.target.value)}
              placeholder="Optional note explaining why this is the right answer — helps guide the AI's diagnosis."
              className={`${TEXTAREA_CLASSES} min-h-[84px]`}
            />
          </div>

          <Button type="submit" loading={loading} className="w-full">
            {loading ? 'Saving...' : 'Save question'}
          </Button>
        </form>
      </main>
    </div>
  )
}
