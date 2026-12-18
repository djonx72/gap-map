import { useEffect, useState } from 'react'
import {
  Reveal,
  CountUp,
  GapLine,
  ScoreRing,
  ProgressBar,
  Spotlight,
  AnimatedTabs,
} from '../components/motion/index.js'
import SegmentedControl from '../components/common/SegmentedControl.jsx'
import Button from '../components/common/Button.jsx'
import AuthButton from '../components/auth/AuthButton.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import {
  Dialog,
  ConfirmDialog,
  useToast,
  useProgress,
  useDelayedLoading,
} from '../components/feedback/index.js'

const TAB_ITEMS = [
  { id: 'overview', label: 'Overview', panelId: 'panel-overview' },
  { id: 'mastery', label: 'Mastery', panelId: 'panel-mastery' },
  { id: 'gaps', label: 'Concept gaps', panelId: 'panel-gaps' },
]

const SEGMENT_ITEMS = [
  { id: 'topic', label: 'By topic' },
  { id: 'concept', label: 'By concept' },
  { id: 'student', label: 'By student' },
]

export default function MotionGalleryPage() {
  const { toast } = useToast()
  const progress = useProgress()

  const [reducedPreview, setReducedPreview] = useState(false)
  const [countVal, setCountVal] = useState(84)
  const [lineProgress, setLineProgress] = useState(0.65)
  const [barVal, setBarVal] = useState(68)
  const [tab, setTab] = useState('overview')
  const [segment, setSegment] = useState('topic')

  const [modalOpen, setModalOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const [btnLoading, setBtnLoading] = useState(false)
  const [btnStatus, setBtnStatus] = useState('idle')

  const [rawLoading, setRawLoading] = useState(false)
  const showDelayedSkeleton = useDelayedLoading(rawLoading, { delay: 150, min: 300 })

  useEffect(() => {
    if (reducedPreview) {
      document.documentElement.setAttribute('data-reduced-motion', 'true')
    } else {
      document.documentElement.removeAttribute('data-reduced-motion')
    }
    return () => {
      document.documentElement.removeAttribute('data-reduced-motion')
    }
  }, [reducedPreview])

  const triggerButtonDemo = () => {
    setBtnStatus('idle')
    setBtnLoading(true)
    setTimeout(() => {
      setBtnLoading(false)
      setBtnStatus('success')
    }, 500)
  }

  const triggerLoadSim = (ms) => {
    setRawLoading(true)
    setTimeout(() => setRawLoading(false), ms)
  }

  return (
    <div className="min-h-screen bg-paper text-charcoal px-6 py-10">
      <div className="scroll-progress" aria-hidden="true" />
      <div className="mx-auto max-w-5xl flex flex-col gap-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
              Dev-only motion gallery
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink mt-1">
              Motion &amp; Feedback Primitives
            </h1>
          </div>

          <label className="inline-flex items-center gap-2.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={reducedPreview}
              onChange={(e) => setReducedPreview(e.target.checked)}
              className="accent-ink"
            />
            Preview reduced motion
          </label>
        </header>

        {/* Reveal & Stagger */}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-xl font-semibold text-ink">Reveal &amp; Stagger</h2>
          <div className="stagger grid grid-cols-1 sm:grid-cols-3 gap-4">
            {['Fractions', 'Linear equations', 'Ratios'].map((label, i) => (
              <Reveal key={label} index={i}>
                <Spotlight className="lift rounded-2xl border border-border bg-surface p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate">
                    Sample data
                  </p>
                  <p className="mt-2 font-display text-lg font-medium text-ink">{label}</p>
                  <a href="#spotlight" className="link-slide mt-3 text-xs font-semibold text-amber-dark">
                    Inspect concept
                  </a>
                </Spotlight>
              </Reveal>
            ))}
          </div>
        </section>

        {/* CountUp, ScoreRing, ProgressBar, GapLine */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
            <h2 className="font-display text-lg font-semibold text-ink">CountUp &amp; ScoreRing</h2>
            <div className="flex items-center gap-6">
              <ScoreRing value={countVal} color="sage" label="Mastery" />
              <div className="flex flex-col gap-2">
                <div className="text-3xl font-semibold text-ink">
                  <CountUp value={countVal} suffix="%" />
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" className="py-1.5 px-3 text-xs" onClick={() => setCountVal((v) => Math.min(100, v + 12))}>
                    +12%
                  </Button>
                  <Button variant="secondary" className="py-1.5 px-3 text-xs" onClick={() => setCountVal(42)}>
                    Reset to 42%
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
            <h2 className="font-display text-lg font-semibold text-ink">GapLine &amp; ProgressBar</h2>
            <div className="flex items-center gap-6">
              <GapLine variant="signature" className="w-32 h-6" />
              <GapLine progress={lineProgress} className="w-32 h-6" ariaLabel="Controlled gap line" />
            </div>
            <label className="flex items-center gap-3 text-xs text-slate">
              <span>GapLine progress</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={lineProgress}
                onChange={(e) => setLineProgress(Number(e.target.value))}
                className="flex-1"
              />
            </label>
            <ProgressBar value={barVal} label="Class completion" tone="amber" />
            <div className="flex gap-2">
              <Button variant="secondary" className="py-1.5 px-3 text-xs" onClick={() => setBarVal(25)}>25%</Button>
              <Button variant="secondary" className="py-1.5 px-3 text-xs" onClick={() => setBarVal(68)}>68%</Button>
              <Button variant="secondary" className="py-1.5 px-3 text-xs" onClick={() => setBarVal(100)}>100%</Button>
            </div>
          </div>
        </section>

        {/* AnimatedTabs & SegmentedControl */}
        <section className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
          <h2 className="font-display text-lg font-semibold text-ink">AnimatedTabs &amp; SegmentedControl</h2>
          <div className="flex flex-wrap items-center gap-6">
            <AnimatedTabs
              mode="tabs"
              options={TAB_ITEMS}
              value={tab}
              onChange={setTab}
              ariaLabel="Demo tabs"
              size="md"
            />
            <SegmentedControl
              options={SEGMENT_ITEMS}
              value={segment}
              onChange={setSegment}
              ariaLabel="Demo segmented control"
            />
          </div>
          <p className="text-xs text-slate">
            Active tab: <strong className="text-ink">{tab}</strong> · Active choice:{' '}
            <strong className="text-ink">{segment}</strong> (try Arrow keys, Home, End)
          </p>
        </section>

        {/* Feedback: Toasts, Dialogs, RouteProgress */}
        <section className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-5">
          <h2 className="font-display text-lg font-semibold text-ink">Feedback Primitives</h2>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" className="py-2 px-3.5 text-xs" onClick={() => toast.success('Quiz published', { description: 'Students can now submit answers.' })}>
              Success toast
            </Button>
            <Button variant="secondary" className="py-2 px-3.5 text-xs" onClick={() => toast.error('Save failed', { description: 'Please check your connection.' })}>
              Error toast
            </Button>
            <Button variant="secondary" className="py-2 px-3.5 text-xs" onClick={() => toast.info('Sample data loaded')}>
              Info toast
            </Button>
            <Button variant="secondary" className="py-2 px-3.5 text-xs" onClick={() => setModalOpen(true)}>
              Open modal
            </Button>
            <Button variant="secondary" className="py-2 px-3.5 text-xs" onClick={() => setSheetOpen(true)}>
              Open sheet
            </Button>
            <Button variant="danger" className="py-2 px-3.5 text-xs" onClick={() => setConfirmOpen(true)}>
              Confirm destructive
            </Button>
            <Button variant="secondary" className="py-2 px-3.5 text-xs" onClick={() => progress.start()}>
              Start route progress
            </Button>
            <Button variant="secondary" className="py-2 px-3.5 text-xs" onClick={() => progress.done()}>
              Finish route progress
            </Button>
          </div>
        </section>

        {/* Buttons & Delayed Skeleton */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
            <h2 className="font-display text-lg font-semibold text-ink">Button &amp; AuthButton</h2>
            <div className="flex flex-wrap items-center gap-3">
              <Button loading={btnLoading} status={btnStatus} onClick={triggerButtonDemo}>
                Save changes
              </Button>
              <Button variant="secondary" onClick={() => setBtnStatus('success')}>
                Flash check
              </Button>
            </div>
            <AuthButton loading={btnLoading} status={btnStatus} onClick={triggerButtonDemo} type="button">
              Sign in to GapMap
            </AuthButton>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4">
            <h2 className="font-display text-lg font-semibold text-ink">Skeleton &amp; useDelayedLoading</h2>
            <div className="flex gap-2">
              <Button variant="secondary" className="py-1.5 px-3 text-xs" onClick={() => triggerLoadSim(80)}>
                Fast load (80ms — no flash)
              </Button>
              <Button variant="secondary" className="py-1.5 px-3 text-xs" onClick={() => triggerLoadSim(500)}>
                Slow load (500ms)
              </Button>
            </div>
            <SkeletonBlock loading={showDelayedSkeleton} height="56px" radius="0.75rem">
              <div className="rounded-xl border border-border bg-paper px-4 py-3 text-sm text-ink">
                Loaded content (cross-fades cleanly from shimmer).
              </div>
            </SkeletonBlock>
            <div className="flex flex-col gap-2">
              <SkeletonBlock index={0} height="14px" width="80%" />
              <SkeletonBlock index={1} height="14px" width="60%" />
              <SkeletonBlock index={2} height="14px" width="70%" />
            </div>
          </div>
        </section>
      </div>

      <Dialog open={modalOpen} title="Native modal dialog" onClose={() => setModalOpen(false)} showCloseButton>
        <p className="text-sm text-charcoal">
          Built on native &lt;dialog&gt; with showModal(), focus restoration, scroll lock, and @starting-style.
        </p>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setModalOpen(false)}>Close</Button>
        </div>
      </Dialog>

      <Dialog open={sheetOpen} title="Side sheet panel" variant="sheet" onClose={() => setSheetOpen(false)} showCloseButton>
        <p className="text-sm text-charcoal">
          Mobile &amp; side panel variant using the same native &lt;dialog&gt; primitive.
        </p>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete sample class"
        body="This action demonstrates typed confirmation with brick styling only on the confirm button."
        confirmLabel="Delete class"
        confirmText="JHS 2A"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          toast.success('Confirmed deletion')
        }}
      />
    </div>
  )
}
