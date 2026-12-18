import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MathStepsInput from '../components/quiz/MathStepsInput.jsx'

function Harness({ initial = '' }) {
  const [val, setVal] = useState(initial)
  return (
    <div>
      <MathStepsInput value={val} onChange={setVal} />
      <output data-testid="serialized">{val}</output>
    </div>
  )
}

describe('MathStepsInput', () => {
  it('renders numbered steps, adds steps via button or Enter, removes steps, and serializes as newline text', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    const step1 = screen.getByLabelText('Step 1')
    await user.type(step1, '2x = 10 - 4{Enter}')

    const step2 = await screen.findByLabelText('Step 2')
    await user.type(step2, '2x = 6')

    await user.click(screen.getByRole('button', { name: /add step/i }))
    const step3 = await screen.findByLabelText('Step 3')
    await user.type(step3, 'x = 3')

    expect(screen.getByTestId('serialized')).toHaveTextContent('2x = 10 - 4 2x = 6 x = 3')

    // Remove step 2
    await user.click(screen.getByRole('button', { name: 'Remove step 2' }))
    expect(screen.queryByLabelText('Step 3')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Step 2')).toHaveValue('x = 3')
  })
})

it('inserts math at the active caret and previews it', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const step = screen.getByLabelText('Step 1')
  await user.click(step)
  await user.click(screen.getByRole('button', { name: 'Insert fraction' }))
  expect(step).toHaveValue('$\\frac{}{}$')
  expect(step.selectionStart).toBe(7)
  await user.type(step, '1', { skipClick: true })
  expect(step).toHaveValue('$\\frac{1}{}$')
})
