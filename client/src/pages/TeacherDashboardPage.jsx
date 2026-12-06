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
import { useAuth } from '../hooks/useAuth.js'
import { useAsync } from '../hooks/useAsync.js'
import { getTeacherClasses } from '../services/classApi.js'

export default function TeacherDashboardPage() {
  const navigate = useNavigate()
  const { profile } = useAuth()

  const loadClasses = useCallback(() => getTeacherClasses(), [])
  const { data: classes, loading, error } = useAsync(loadClasses, { initialData: [] })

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
          ) : loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SkeletonBlock height="120px" radius="0.75rem" />
              <SkeletonBlock height="120px" radius="0.75rem" />
              <SkeletonBlock height="120px" radius="0.75rem" />
            </div>
          ) : classes.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {classes.map(c => (
                <ClassCard key={c.id} {...c} code={c.class_code} />
              ))}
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
                    className="font-medium text-amber hover:text-amber-hover transition-colors duration-150 mt-1"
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
