/**
 * TeacherDashboardPage — dashboard for teachers.
 */
import { useCallback } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { LayoutGrid } from 'lucide-react'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import ClassCard from '../components/dashboard/ClassCard.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import Reveal from '../components/motion/Reveal.jsx'
import { useDelayedLoading } from '../components/feedback/index.js'
import { useAuth } from '../hooks/useAuth.js'
import { useAsync } from '../hooks/useAsync.js'
import { useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { getTeacherClasses } from '../services/classApi.js'

export default function TeacherDashboardPage() {
  useDocumentTitle('Teacher dashboard')
  const navigate = useNavigate()
  const { profile } = useAuth()

  const loadClasses = useCallback(() => getTeacherClasses(), [])
  const { data: classes, loading, error } = useAsync(loadClasses, { initialData: [] })
  const showSkeleton = useDelayedLoading(loading)

  const name   = profile?.full_name  ?? 'Teacher'
  const school = profile?.school_name ?? 'School'

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12 md:py-16">
        <section className="mb-10" aria-label="Welcome">
          <h1 className="font-display text-3xl md:text-4xl font-semibold leading-tight mb-1 text-ink">
            Good to see you, {name.split(' ')[0]}.
          </h1>
          <p className="text-sm text-slate">
            {school} · Teacher
          </p>
        </section>

        <section aria-label="Your classes">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold text-charcoal">
              Your classes
            </h2>
            <Button onClick={() => navigate('/create-class')} className="py-2 px-4 text-xs">
              Create Class
            </Button>
          </div>

          {error ? (
            <ErrorBanner className="mb-6">{error}</ErrorBanner>
          ) : showSkeleton ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SkeletonBlock index={0} height="120px" radius="0.75rem" />
              <SkeletonBlock index={1} height="120px" radius="0.75rem" />
              <SkeletonBlock index={2} height="120px" radius="0.75rem" />
            </div>
          ) : loading ? null : classes.length > 0 ? (
            <div className="stagger grid grid-cols-1 md:grid-cols-2 gap-4">
              {classes.map((c, idx) =>
                idx < 12 ? (
                  <Reveal key={c.id} index={idx}>
                    <ClassCard {...c} code={c.class_code} />
                  </Reveal>
                ) : (
                  <ClassCard key={c.id} {...c} code={c.class_code} />
                )
              )}
            </div>
          ) : (
            <EmptyState
              icon={<LayoutGrid size={22} className="text-slate" aria-hidden="true" />}
              heading="You haven't created a class yet"
              body={
                <span className="flex flex-col items-center gap-3">
                  Once you create a class, your students can join with a code and you&apos;ll be able to see where they&apos;re getting stuck.
                  <Link
                    to="/create-class"
                    className="link-slide font-medium text-amber hover:text-amber-hover transition-colors duration-150 mt-1"
                  >
                    Create your first class
                  </Link>
                </span>
              }
            />
          )}
        </section>
      </main>
    </div>
  )
}
