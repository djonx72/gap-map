import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { mockSignIn, mockSignOut, mockReloadProfile } = vi.hoisted(() => ({
  mockSignIn: vi.fn(),
  mockSignOut: vi.fn(),
  mockReloadProfile: vi.fn(),
}))

vi.mock('../lib/supabaseClient.js', () => ({
  default: {
    auth: {
      signInWithPassword: mockSignIn,
      signOut: mockSignOut,
    },
  },
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    loading: false,
    reloadProfile: mockReloadProfile,
  }),
}))

import LoginPage from '../pages/LoginPage.jsx'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/teacher-dashboard" element={<div>Teacher Dashboard</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('signs in, reloads profile, and navigates to the role dashboard', async () => {
    const user = userEvent.setup()
    mockSignIn.mockResolvedValueOnce({ data: { user: { id: 'u-1' } }, error: null })
    mockReloadProfile.mockResolvedValueOnce({ id: 'u-1', role: 'teacher' })

    renderLogin()

    await user.type(screen.getByLabelText(/email/i), 'teacher@school.edu')
    await user.type(screen.getByLabelText(/^password/i), 'Secret123!')
    await user.click(screen.getByRole('button', { name: /log in/i }))

    expect(await screen.findByText('Teacher Dashboard')).toBeInTheDocument()
    expect(mockReloadProfile).toHaveBeenCalledWith('u-1')
  })

  it('shows an error instead of hanging forever if the user profile is missing', async () => {
    const user = userEvent.setup()
    mockSignIn.mockResolvedValueOnce({ data: { user: { id: 'u-2' } }, error: null })
    mockReloadProfile.mockResolvedValueOnce(null)
    mockSignOut.mockResolvedValueOnce({ error: null })

    renderLogin()

    await user.type(screen.getByLabelText(/email/i), 'orphan@school.edu')
    await user.type(screen.getByLabelText(/^password/i), 'Secret123!')
    await user.click(screen.getByRole('button', { name: /log in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/account profile is incomplete/i)
    expect(mockSignOut).toHaveBeenCalledTimes(1)
  })
})
