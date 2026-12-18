import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: vi.fn(),
}))

import { useAuth } from '../hooks/useAuth.js'
import LandingPage from '../pages/LandingPage.jsx'
import PrivacyPage from '../pages/PrivacyPage.jsx'
import { getRequestAccessHref, REQUEST_ACCESS_FALLBACK } from '../lib/requestAccess.js'

function renderLanding(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/signup" element={<div>Signup Page</div>} />
        <Route path="/forgot-password" element={<div>Forgot Password Page</div>} />
        <Route path="/teacher-dashboard" element={<div>Teacher Dashboard</div>} />
        <Route path="/student-dashboard" element={<div>Student Dashboard</div>} />
        <Route path="/reset-password" element={<div>Reset Password Page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('getRequestAccessHref', () => {
  it('returns VITE_PILOT_REQUEST_URL when set (taking precedence over email)', () => {
    expect(
      getRequestAccessHref({
        VITE_PILOT_REQUEST_URL: 'https://gapmap.school/pilot',
        VITE_CONTACT_EMAIL: 'hello@gapmap.school',
      })
    ).toBe('https://gapmap.school/pilot')
  })

  it('falls back to mailto when only VITE_CONTACT_EMAIL is set', () => {
    expect(
      getRequestAccessHref({
        VITE_PILOT_REQUEST_URL: '   ',
        VITE_CONTACT_EMAIL: 'pilot@gapmap.school',
      })
    ).toBe('mailto:pilot@gapmap.school?subject=GapMap%20pilot%20access%20request')
  })

  it('returns null when neither env var is set', () => {
    expect(getRequestAccessHref({})).toBeNull()
    expect(
      getRequestAccessHref({ VITE_PILOT_REQUEST_URL: '', VITE_CONTACT_EMAIL: '  ' })
    ).toBeNull()
  })
})

describe('LandingPage', () => {
  const OriginalIO = globalThis.IntersectionObserver

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.style.overflow = ''
  })

  afterEach(() => {
    globalThis.IntersectionObserver = OriginalIO
  })

  it('renders public landing page with one h1, landmarks, CTAs to /signup and /login, fallback text, and zero console errors', () => {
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
    expect(screen.getByRole('heading', { level: 2, name: 'Built for the people in the classroom.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'AI-assisted. Teacher-led.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Common questions.' })).toBeInTheDocument()
    expect(
      screen.getByText('Diagnoses are AI-assisted; teachers stay in charge.')
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')

    // Fallback text when pilot request env vars are unset
    expect(screen.getAllByText(REQUEST_ACCESS_FALLBACK).length).toBeGreaterThanOrEqual(1)

    const signUpLinks = screen.getAllByRole('link', { name: 'Sign up' })
    const logInLinks = screen.getAllByRole('link', { name: 'Log in' })
    expect(signUpLinks.length).toBeGreaterThanOrEqual(3)
    expect(logInLinks.length).toBeGreaterThanOrEqual(3)
    for (const link of signUpLinks) {
      expect(link).toHaveAttribute('href', '/signup')
    }
    for (const link of logInLinks) {
      expect(link).toHaveAttribute('href', '/login')
    }

    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('toggles nav scrolled state class when the top sentinel leaves the viewport', () => {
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

    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding()

    const header = screen.getByRole('banner')
    expect(header).not.toHaveClass('gm-nav--scrolled')
    expect(header).toHaveAttribute('data-scrolled', 'false')

    const sentinel = screen.getByTestId('nav-scroll-sentinel')
    const navObserver = observers.find((obs) => obs.targets.includes(sentinel))
    expect(navObserver).toBeDefined()

    act(() => {
      navObserver.cb([{ target: sentinel, isIntersecting: false }])
    })
    expect(header).toHaveClass('gm-nav--scrolled')
    expect(header).toHaveAttribute('data-scrolled', 'true')

    act(() => {
      navObserver.cb([{ target: sentinel, isIntersecting: true }])
    })
    expect(header).not.toHaveClass('gm-nav--scrolled')
  })

  it('opens mobile menu sheet with focus trap, closes on Escape, and restores focus to trigger', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding()

    const menuButton = screen.getByRole('button', { name: 'Open menu' })
    menuButton.focus()
    fireEvent.click(menuButton)

    const sheet = screen.getByRole('dialog', { name: 'Menu' })
    expect(sheet).toBeInTheDocument()
    expect(sheet).toHaveAttribute('data-variant', 'sheet')
    expect(within(sheet).getByRole('link', { name: 'How it works' })).toBeInTheDocument()
    expect(within(sheet).getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')

    // Focus moved inside the sheet
    expect(sheet.contains(document.activeElement)).toBe(true)

    // Escape closes and restores focus to trigger button
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(menuButton)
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

  it('ProblemSection renders both score and diagnosis in DOM, supports aria-pressed toggle, and shows diagnosis directly under reduced motion', () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding()

    const cardA = screen.getByRole('button', { name: /Student A/i })
    const cardB = screen.getByRole('button', { name: /Student B/i })

    // Under reduced motion, diagnosis side is shown directly
    expect(cardA).toHaveAttribute('aria-pressed', 'true')
    expect(cardB).toHaveAttribute('aria-pressed', 'true')
    expect(within(cardA).getByText('Added the denominators as well as the numerators')).toBeInTheDocument()
    expect(within(cardB).getByText("Hasn't met equivalent fractions yet")).toBeInTheDocument()
    // Both 4/10 score and diagnosis stay in the DOM
    expect(within(cardA).getAllByText('4/10').length).toBeGreaterThanOrEqual(1)

    // Manual toggle flips aria-pressed
    fireEvent.click(cardA)
    expect(cardA).toHaveAttribute('aria-pressed', 'false')
    expect(within(cardA).getByText('Added the denominators as well as the numerators')).toBeInTheDocument()

    window.matchMedia = originalMatchMedia
  })

  it('HowItWorksSection switches scenes by active step and provides text equivalents for all scenes', () => {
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

    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding()

    // Text equivalents present for all 3 scenes
    expect(screen.getByText(/Sample question card showing a fractions quiz stem/i)).toBeInTheDocument()
    expect(screen.getByText(/Sample worked answer 1\/2 \+ 1\/3 = 2\/5/i)).toBeInTheDocument()
    expect(screen.getByText(/Sample mini class heatmap beside a next-lesson summary card/i)).toBeInTheDocument()

    expect(screen.getByTestId('story-scene-0')).toHaveAttribute('data-active', 'true')
    expect(screen.getByTestId('story-scene-1')).toHaveAttribute('data-active', 'false')

    // Trigger IntersectionObserver for step 2 (index 1)
    const step1El = document.querySelector('[data-step-index="1"]')
    const stepObserver = observers.find((obs) => obs.targets.includes(step1El))
    expect(stepObserver).toBeDefined()

    act(() => {
      stepObserver.cb([{ target: step1El, isIntersecting: true }])
    })
    expect(screen.getByTestId('story-scene-1')).toHaveAttribute('data-active', 'true')
    expect(screen.getByTestId('story-scene-0')).toHaveAttribute('data-active', 'false')

    // Click step 3 ("Act") button directly
    fireEvent.click(screen.getByRole('button', { name: /03\s*Act/i }))
    expect(screen.getByTestId('story-scene-2')).toHaveAttribute('data-active', 'true')
  })

  it('RootCauseSection renders ordered prerequisite chain with accessible label and expandable nodes', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding()

    const list = screen.getByRole('list', {
      name: /Prerequisite concept chain from symptom to root cause/i,
    })
    expect(list).toBeInTheDocument()

    const chemBtn = within(list).getByRole('button', { name: /Balancing chemical equations/i })
    expect(chemBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(chemBtn)
    expect(chemBtn).toHaveAttribute('aria-expanded', 'true')
    expect(
      within(chemBtn).getByText(/pick whole-number coefficients/i)
    ).toBeInTheDocument()
  })

  it('AudiencesSection switches between Teachers and Students tabs', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding()

    const teachersTab = screen.getByRole('tab', { name: 'Teachers' })
    const studentsTab = screen.getByRole('tab', { name: 'Students' })
    expect(teachersTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText('Build a reusable question bank and publish quizzes in minutes.')
    ).toBeVisible()

    fireEvent.click(studentsTab)
    expect(studentsTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText('Join a class with a six-character code and take quizzes on any device.')
    ).toBeVisible()
  })

  it('FaqSection operates as a single-open accordion with aria-expanded and aria-controls', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding()

    const q1 = screen.getByRole('button', { name: 'How do teachers and students get in?' })
    const q2 = screen.getByRole('button', { name: "Do students see the AI's notes about them?" })

    expect(q1).toHaveAttribute('aria-expanded', 'true')
    expect(q1).toHaveAttribute('aria-controls', 'faq-panel-access')
    expect(q2).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(q2)
    expect(q1).toHaveAttribute('aria-expanded', 'false')
    expect(q2).toHaveAttribute('aria-expanded', 'true')
  })

  it('PrivacyPage renders verbatim PRIVACY.md content with sticky table of contents', () => {
    useAuth.mockReturnValue({ user: null, profile: null, loading: false, isRecoverySession: false })
    renderLanding('/privacy')

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /GapMap — Data Retention & Privacy Policy \(Phase 1 Prototype\)/i,
      })
    ).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Privacy policy sections' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '1. Data Minimisation' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '5. Sub-Processors' })).toBeInTheDocument()
  })
})
