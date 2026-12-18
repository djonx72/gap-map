import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: vi.fn(),
}))

import { useAuth } from '../hooks/useAuth.js'
import ProtectedRoute from '../components/auth/ProtectedRoute.jsx'

function renderWithRouter(allowedRole) {
  return render(
    <MemoryRouter initialEntries={['/protected']}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/reset-password" element={<div>Reset Password Page</div>} />
        <Route path="/student-dashboard" element={<div>Student Dashboard</div>} />
        <Route path="/teacher-dashboard" element={<div>Teacher Dashboard</div>} />
        <Route
          path="/protected"
          element={
            <ProtectedRoute allowedRole={allowedRole}>
              <div>Secret Teacher Area</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  )
}

describe('ProtectedRoute', () => {
  it('renders loading indicator while auth state is loading', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: true })
    renderWithRouter('teacher')
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('redirects unauthenticated users to /login', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: false })
    renderWithRouter('teacher')
    expect(screen.getByText('Login Page')).toBeInTheDocument()
  })

  it('redirects users with a mismatched valid role to their own dashboard', () => {
    useAuth.mockReturnValue({
      user: { id: 'u1' },
      profile: { role: 'student' },
      loading: false,
    })
    renderWithRouter('teacher')
    expect(screen.getByText('Student Dashboard')).toBeInTheDocument()
  })

  it('redirects authenticated users with no profile to /login', () => {
    useAuth.mockReturnValue({
      user: { id: 'u1' },
      profile: null,
      loading: false,
    })
    renderWithRouter('teacher')
    expect(screen.getByText('Login Page')).toBeInTheDocument()
  })

  it('renders children when user is authenticated and matches allowedRole', () => {
    useAuth.mockReturnValue({
      user: { id: 'u1' },
      profile: { role: 'teacher' },
      loading: false,
      isRecoverySession: false,
    })
    renderWithRouter('teacher')
    expect(screen.getByText('Secret Teacher Area')).toBeInTheDocument()
  })

  it('redirects users with an active password recovery session to /reset-password', () => {
    useAuth.mockReturnValue({
      user: { id: 'u1' },
      profile: null,
      loading: false,
      isRecoverySession: true,
    })
    renderWithRouter('teacher')
    expect(screen.getByText('Reset Password Page')).toBeInTheDocument()
  })
})
