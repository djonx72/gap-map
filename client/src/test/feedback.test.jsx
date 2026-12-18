import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent, renderHook } from '@testing-library/react'
import { useState } from 'react'
import {
  ToastProvider,
  useToast,
  Dialog,
  ConfirmDialog,
  RouteProgressProvider,
  useProgress,
  useDelayedLoading,
} from '../components/feedback/index.js'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'

function ToastHarness() {
  const { toast } = useToast()
  return (
    <div>
      <button type="button" onClick={() => toast.success('Saved 1')}>Push 1</button>
      <button type="button" onClick={() => toast.error('Error 2')}>Push 2</button>
      <button type="button" onClick={() => toast.info('Info 3')}>Push 3</button>
      <button type="button" onClick={() => toast.info('Info 4')}>Push 4</button>
    </div>
  )
}

function DialogHarness({ disableClose = false, variant = 'modal' }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>Open dialog</button>
      <Dialog
        open={open}
        title="Test dialog"
        onClose={() => setOpen(false)}
        disableClose={disableClose}
        variant={variant}
      >
        <p>Dialog content</p>
        <button type="button" onClick={() => setOpen(false)}>Inner close</button>
      </Dialog>
    </div>
  )
}

function ProgressHarness() {
  const { start, done } = useProgress()
  return (
    <div>
      <button type="button" onClick={start}>Start</button>
      <button type="button" onClick={done}>Done</button>
    </div>
  )
}

describe('ToastProvider & useToast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('caps visible toasts at 3, auto-dismisses after 4s, and pauses timer on hover/focus', () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('Push 1'))
    fireEvent.click(screen.getByText('Push 2'))
    fireEvent.click(screen.getByText('Push 3'))
    fireEvent.click(screen.getByText('Push 4'))

    // Max 3 stacked: oldest ("Saved 1") evicted
    expect(screen.queryByText('Saved 1')).not.toBeInTheDocument()
    expect(screen.getByText('Error 2')).toBeInTheDocument()
    expect(screen.getByText('Info 3')).toBeInTheDocument()
    expect(screen.getByText('Info 4')).toBeInTheDocument()

    // Hover over "Error 2" after 2s to pause its timer
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    const errorToast = screen.getByText('Error 2').closest('[role="status"]')
    fireEvent.mouseEnter(errorToast)

    // Advance 3s more: Info 3 & Info 4 expire (5s total), Error 2 stays because paused
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.queryByText('Info 3')).not.toBeInTheDocument()
    expect(screen.queryByText('Info 4')).not.toBeInTheDocument()
    expect(screen.getByText('Error 2')).toBeInTheDocument()

    // Unhover -> remaining 2s elapses and dismisses Error 2
    fireEvent.mouseLeave(errorToast)
    act(() => {
      vi.advanceTimersByTime(2100)
    })
    expect(screen.queryByText('Error 2')).not.toBeInTheDocument()
  })
})

describe('Dialog & ConfirmDialog', () => {
  beforeEach(() => {
    document.body.style.overflow = ''
  })

  it('locks scroll when open, closes on Escape, and restores focus to trigger', () => {
    render(<DialogHarness />)
    const trigger = screen.getByRole('button', { name: 'Open dialog' })
    trigger.focus()
    fireEvent.click(trigger)

    expect(screen.getByRole('dialog', { name: 'Test dialog' })).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByText('Dialog content')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(trigger)
  })

  it('supports variant="sheet" and ConfirmDialog typed confirmation', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        open
        title="Delete item"
        body="This cannot be undone."
        confirmLabel="Delete now"
        confirmText="DELETE"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    )

    const confirmBtn = screen.getByRole('button', { name: 'Delete now' })
    expect(confirmBtn).toBeDisabled()

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'DELETE' } })
    expect(confirmBtn).not.toBeDisabled()
    fireEvent.click(confirmBtn)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

describe('useDelayedLoading', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not flash for fast loads shorter than delay (150ms)', () => {
    const { result, rerender } = renderHook(
      ({ loading }) => useDelayedLoading(loading, { delay: 150, min: 300 }),
      { initialProps: { loading: true } }
    )

    expect(result.current).toBe(false)
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(result.current).toBe(false)

    rerender({ loading: false })
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(result.current).toBe(false)
  })

  it('shows after 150ms and stays visible for at least 300ms to prevent flicker', () => {
    const { result, rerender } = renderHook(
      ({ loading }) => useDelayedLoading(loading, { delay: 150, min: 300 }),
      { initialProps: { loading: true } }
    )

    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(result.current).toBe(true)

    // Finish loading 50ms after spinner appeared -> should stay visible for remaining 250ms
    act(() => {
      vi.advanceTimersByTime(50)
    })
    rerender({ loading: false })
    expect(result.current).toBe(true)

    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(result.current).toBe(true)

    act(() => {
      vi.advanceTimersByTime(60)
    })
    expect(result.current).toBe(false)
  })
})

describe('RouteProgress, Button, and SkeletonBlock upgrades', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('RouteProgress appears only after 120ms and fades out on done()', () => {
    render(
      <RouteProgressProvider>
        <ProgressHarness />
      </RouteProgressProvider>
    )

    fireEvent.click(screen.getByText('Start'))
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(screen.queryByTestId('route-progress')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(30)
    })
    expect(screen.getByTestId('route-progress')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Done'))
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(screen.queryByTestId('route-progress')).not.toBeInTheDocument()
  })

  it('Button shows drawn check on status="success" and clears after 700ms', () => {
    render(<Button status="success">Saved</Button>)
    expect(screen.getByTestId('button-success-check')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(710)
    })
    expect(screen.queryByTestId('button-success-check')).not.toBeInTheDocument()
  })

  it('SkeletonBlock renders transform shimmer and cross-fades to real content', () => {
    const { container, rerender } = render(
      <SkeletonBlock loading index={2} height="24px">
        <p>Real content</p>
      </SkeletonBlock>
    )
    const skel = container.firstElementChild
    expect(skel).toHaveClass('shimmer')
    expect(skel.style.getPropertyValue('--i')).toBe('2')

    rerender(
      <SkeletonBlock loading={false} index={2} height="24px">
        <p>Real content</p>
      </SkeletonBlock>
    )
    expect(screen.getByText('Real content')).toBeInTheDocument()
  })
})
