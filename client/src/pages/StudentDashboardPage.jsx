import { useState, useCallback } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { BookOpen, RefreshCw } from 'lucide-react'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import SchoolClassCard from '../components/dashboard/SchoolClassCard.jsx'
import JoinClassModal from '../components/dashboard/JoinClassModal.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useDelayedLoading } from '../components/feedback/index.js'
import { useAuth } from '../hooks/useAuth.js'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getSchoolClasses } from '../services/classApi.js'
import { getPracticeRecommendations } from '../services/practiceApi.js'

export default function StudentDashboardPage() {
  useDocumentTitle('Student dashboard')
  const navigate = useNavigate()
  const { profile } = useAuth()

  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false)
  const [preselectedClassName, setPreselectedClassName] = useState('')

  const loadSchoolClasses = useCallback(async () => {
    const classesData = await getSchoolClasses()
    return classesData.map(cls => ({
      id: cls.id,
      name: cls.name,
      subject: cls.subject,
      teacherName: cls.teacher_name,
      isEnrolled: cls.is_enrolled,
    }))
  }, [])

  const { data: classes, loading, error, reload } = useAsync(loadSchoolClasses, { initialData: [] })
  const loadRecs = useCallback(() => getPracticeRecommendations(), [])
  const { data: recData, loading: recsLoading } = useAsync(loadRecs)
  const topPractice = Array.isArray(recData?.recommendations) && recData.recommendations[0] ? recData.recommendations[0] : null
  const showSkeleton = useDelayedLoading(loading)

  const handleClassClick = (cls) => {
    if (cls.isEnrolled) {
      navigate(`/student/class/${cls.id}`)
    } else {
      setPreselectedClassName(cls.name)
      setIsJoinModalOpen(true)
    }
  }

  const handleOpenJoinModal = () => {
    setPreselectedClassName('')
    setIsJoinModalOpen(true)
  }

  const name = profile?.full_name ?? ''

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12 md:py-16">
        <section className="mb-10 flex flex-wrap items-end justify-between gap-4" aria-label="Welcome">
          <div>
            <h1 className="font-display text-3xl md:text-4xl font-semibold leading-tight mb-1 text-ink">
              Hey, {name.split(' ')[0]}.
            </h1>
            <p className="text-sm text-slate">Student</p>
          </div>
          <Link
            to="/profile"
            className="text-sm font-medium text-ink underline-offset-4 hover:underline"
          >
            Your profile
          </Link>
        </section>

        <section className="mb-10" aria-label="Today's practice">
          {!recsLoading && topPractice ? (
            <div className="rounded-2xl border border-border bg-surface p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate mb-1">
                  Recommended next step
                </p>
                <h2 className="font-display text-xl font-semibold text-ink">
                  Today&apos;s practice: {topPractice.name}, about 5 minutes
                </h2>
                {topPractice.reason && (
                  <p className="text-sm text-slate mt-0.5">{topPractice.reason}</p>
                )}
              </div>
              <Button onClick={() => navigate(`/practice?conceptId=${encodeURIComponent(topPractice.concept_id)}`)}>
                Start
              </Button>
            </div>
          ) : !recsLoading ? (
            <div className="rounded-2xl border border-dashed border-border-input bg-surface px-6 py-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-medium text-ink">
                  No practice recommended yet
                </h2>
                <p className="text-sm text-slate mt-0.5">
                  Take a quiz and your personalised 5-minute practice will appear here.
                </p>
              </div>
              <Link to="/practice" className="text-sm font-medium text-ink underline-offset-4 hover:underline">
                Open practice
              </Link>
            </div>
          ) : null}
        </section>

        <section className="mb-12" aria-label="Classes in your school">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <h2 className="text-xl font-semibold text-charcoal">
              Classes in your school
            </h2>
            <Button onClick={handleOpenJoinModal}>
              Join a class
            </Button>
          </div>

          {error ? (
            <div className="flex flex-col items-start gap-3">
              <ErrorBanner>{error}</ErrorBanner>
              <button
                type="button"
                onClick={reload}
                className="press flex items-center gap-1.5 text-sm font-medium text-amber hover:text-amber-hover transition-colors cursor-pointer"
              >
                <RefreshCw size={14} /> Try again
              </button>
            </div>
          ) : showSkeleton ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="p-6 bg-surface rounded-xl border border-border flex flex-col h-[150px] justify-between">
                  <div>
                    <SkeletonBlock index={i} className="h-6 w-3/4 mb-2" />
                    <SkeletonBlock index={i} className="h-4 w-1/2 mb-4" />
                  </div>
                  <SkeletonBlock index={i} className="h-4 w-1/3" />
                </div>
              ))}
            </div>
          ) : loading ? null : classes.length === 0 ? (
            <EmptyState
              icon={<BookOpen size={22} className="text-slate" aria-hidden="true" />}
              heading="No classes have been created in your school yet"
              body="When teachers in your school create classes, they will appear here."
            />
          ) : (
            <div className="stagger grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
              {classes.map((cls, idx) =>
                idx < 12 ? (
                  <Reveal key={cls.id} index={idx}>
                    <SchoolClassCard
                      name={cls.name}
                      subject={cls.subject}
                      teacherName={cls.teacherName}
                      isEnrolled={cls.isEnrolled}
                      onClick={() => handleClassClick(cls)}
                    />
                  </Reveal>
                ) : (
                  <SchoolClassCard
                    key={cls.id}
                    name={cls.name}
                    subject={cls.subject}
                    teacherName={cls.teacherName}
                    isEnrolled={cls.isEnrolled}
                    onClick={() => handleClassClick(cls)}
                  />
                )
              )}
            </div>
          )}
        </section>
      </main>

      <JoinClassModal
        isOpen={isJoinModalOpen}
        onClose={() => {
          setIsJoinModalOpen(false)
          setPreselectedClassName('')
        }}
        onJoinSuccess={reload}
        preselectedClass={preselectedClassName}
      />
    </div>
  )
}
