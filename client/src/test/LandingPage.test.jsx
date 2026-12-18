import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: vi.fn(),
}))

import { useAuth } from '../hooks/useAuth.js'
import LandingPage from '../pages/LandingPage.jsx'

function renderLanding(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/signup" element={<div>Signup Page</div>} />
        <Route path="/teacher-dashboard" element={<div>Teacher Dashboard</div>} />
        <Route path="/student-dashboard" element={<div>Student Dashboard</div>} />
        <Route path="/reset-password" element={<div>Reset Password Page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('LandingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders public landing page with one h1, landmarks, CTAs to /signup and /login, and zero console errors', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })

    renderLanding()

    const headings1 = screen.getAllByRole('heading', { level: 1 })
    expect(headings1).toHaveLength(1)
    expect(headings1[0]).toHaveTextContent(
      'See exactly what each student is missing, and what to teach next.'
    )

    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Skip to main content/i })).toHaveAttribute(
      'href',
      '#main-content'
    )

    expect(screen.getByRole('heading', { level: 2, name: 'How it works' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'For teachers' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'For students' })).toBeInTheDocument()
    expect(
      screen.getByText('Diagnoses are AI-assisted; teachers stay in charge.')
    ).toBeInTheDocument()

    const signUpLinks = screen.getAllByRole('link', { name: 'Sign up' })
    const logInLinks = screen.getAllByRole('link', { name: 'Log in' })
    expect(signUpLinks.length).toBeGreaterThanOrEqual(2)
    expect(logInLinks.length).toBeGreaterThanOrEqual(2)
    for (const link of signUpLinks) {
      expect(link).toHaveAttribute('href', '/signup')
    }
    for (const link of logInLinks) {
      expect(link).toHaveAttribute('href', '/login')
    }

    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('does not flash the landing page while AuthContext is loading', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: true, isRecoverySession: false })

    renderLanding()

    expect(screen.getByRole('status', { name: /Loading/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })

  it('redirects a logged-in teacher straight to /teacher-dashboard with no landing flash', () => {
    useAuth.mockReturnValue({
      user: { id: 't-1' },
      profile: { role: 'teacher' },
      loading: false,
      isRecoverySession: false,
    })

    renderLanding()

    expect(screen.getByText('Teacher Dashboard')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })

  it('redirects a logged-in student straight to /student-dashboard with no landing flash', () => {
    useAuth.mockReturnValue({
      user: { id: 's-1' },
      profile: { role: 'student' },
      loading: false,
      isRecoverySession: false,
    })

    renderLanding()

    expect(screen.getByText('Student Dashboard')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })
})
