import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { useState } from 'react'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import ClassCodeDisplay from '../components/dashboard/ClassCodeDisplay.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import { ToastProvider } from '../components/feedback/index.js'

const { mockJoinClass, mockCreateClass } = vi.hoisted(() => ({
  mockJoinClass: vi.fn(),
  mockCreateClass: vi.fn(),
}))

vi.mock('../services/classApi.js', () => ({
  joinClass: mockJoinClass,
  createClass: mockCreateClass,
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ama Mensah', role: 'teacher' },
    logout: vi.fn(),
  }),
}))

import JoinClassModal from '../components/dashboard/JoinClassModal.jsx'
import CreateClassPage from '../pages/CreateClassPage.jsx'

function JoinHarness({ onJoinSuccess }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>Open join</button>
      <JoinClassModal
        isOpen={open}
        onClose={() => setOpen(false)}
        onJoinSuccess={onJoinSuccess}
      />
    </div>
  )
}

describe('Dashboard interaction polish', () => {
  const OriginalIO = globalThis.IntersectionObserver

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.style.overflow = ''
  })

  afterEach(() => {
    globalThis.IntersectionObserver = OriginalIO
  })

  it('DashboardNav toggles data-scrolled when sentinel leaves viewport', () => {
    const observers = []
    globalThis.IntersectionObserver = class {
      constructor(cb) {
        this.cb = cb
        this.targets = []
        observers.push(this)
      }
      observe(el) {
        this.targets.push(el)
      }
      disconnect() {}
    }

    render(
      <MemoryRouter>
        <DashboardNav />
      </MemoryRouter>
    )

    const header = screen.getByRole('banner')
    const sentinel = screen.getByTestId('dashboard-nav-sentinel')
    expect(header).toHaveAttribute('data-scrolled', 'false')

    const obs = observers.find((o) => o.targets.includes(sentinel))
    act(() => {
      obs.cb([{ target: sentinel, isIntersecting: false }])
    })
    expect(header).toHaveAttribute('data-scrolled', 'true')
  })

  it('ClassCodeDisplay flips characters in, copies code, switches to Copied, and announces via aria-live', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })

    render(<ClassCodeDisplay name="JHS 2A Maths" subject="Mathematics" code="X7K2P9" />)

    expect(screen.getByLabelText('X7K2P9')).toBeInTheDocument()
    const copyBtn = screen.getByRole('button', { name: 'Copy code' })
    fireEvent.click(copyBtn)

    expect(writeText).toHaveBeenCalledWith('X7K2P9')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Class code X7K2P9 copied to clipboard.')
  })

  it('JoinClassModal uses native Dialog (Esc + focus restore) and shows drawn check on join success', async () => {
    const user = userEvent.setup()
    const onJoinSuccess = vi.fn()
    mockJoinClass.mockResolvedValueOnce({ class: { name: 'JHS 2A Maths' } })

    render(<JoinHarness onJoinSuccess={onJoinSuccess} />)

    const trigger = screen.getByRole('button', { name: 'Open join' })
    trigger.focus()
    await user.click(trigger)

    expect(screen.getByRole('dialog', { name: 'Join a class' })).toBeInTheDocument()

    // Esc closes and restores focus to trigger
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Join a class' })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(trigger)

    // Re-open and submit join code -> drawn check + onJoinSuccess callback
    await user.click(trigger)
    await user.type(screen.getByLabelText(/Class code/i), 'X7K2P9')
    await user.click(screen.getByRole('button', { name: 'Join class' }))

    expect(await screen.findByText("You've joined JHS 2A Maths")).toBeInTheDocument()
    expect(onJoinSuccess).toHaveBeenCalledWith('JHS 2A Maths')
  })

  it('CreateClassPage fires toast on success and sets document title without blocking clicks', async () => {
    const user = userEvent.setup()
    mockCreateClass.mockResolvedValueOnce({ id: 'cls-99', name: 'JHS 3B Science' })

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/create-class']}>
          <Routes>
            <Route path="/create-class" element={<CreateClassPage />} />
            <Route path="/class/:id" element={<div>Class 99</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    )

    expect(document.title).toBe('Create class · GapMap')

    await user.type(screen.getByLabelText(/Class Name/i), 'JHS 3B Science')
    await user.selectOptions(screen.getByLabelText('Class level'), 'jhs_3')
    await user.type(screen.getByLabelText(/Subject/i), 'Integrated Science')
    await user.click(screen.getByRole('button', { name: 'Create class' }))

    expect(await screen.findByText('Class 99')).toBeInTheDocument()
    expect(screen.getByText('Class created')).toBeInTheDocument()
  })

  it('EmptyState renders GapLine illustration with heading and body', () => {
    const { container } = render(
      <EmptyState heading="No quizzes yet" body="Create a quiz to get started." />
    )
    expect(screen.getByRole('heading', { name: 'No quizzes yet' })).toBeInTheDocument()
    expect(container.querySelector('path[pathLength="1"]')).not.toBeNull()
  })
})
