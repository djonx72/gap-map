/**
 * ClassDashboardPage — dashboard for a specific class.
 * Teachers see:
 *  - Class header & copyable class code
 *  - Overview stats (students, questions, analysed answers, avg performance)
 *  - Interactive Students x Topics Gap Heatmap with student & topic drill-downs
 *  - One-click AI Class Summary Report (top 3 gaps + teaching actions)
 *  - Question bank
 */
import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import ClassCodeDisplay from '../components/dashboard/ClassCodeDisplay.jsx'
import ClassOverviewStats from '../components/dashboard/ClassOverviewStats.jsx'
import GapHeatmap from '../components/dashboard/GapHeatmap.jsx'
import AiSummaryReport from '../components/dashboard/AiSummaryReport.jsx'
import StudentDrilldownModal from '../components/dashboard/StudentDrilldownModal.jsx'
import TopicDrilldownModal from '../components/dashboard/TopicDrilldownModal.jsx'
import QuestionCard from '../components/dashboard/QuestionCard.jsx'
import EmptyState from '../components/dashboard/EmptyState.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import supabase from '../lib/supabaseClient.js'
import { useAuth } from '../context/AuthContext.jsx'
import { getClassById } from '../services/classApi.js'
import { getClassQuestions } from '../services/questionApi.js'
import { getClassAnalytics } from '../services/analyticsApi.js'

export default function ClassDashboardPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const isTeacher = profile?.role === 'teacher'

  const [classData, setClassData]       = useState(null)
  const [classLoading, setClassLoading] = useState(true)
  const [classError, setClassError]     = useState(false)

  const [analytics, setAnalytics]               = useState(null)
  const [analyticsLoading, setAnalyticsLoading] = useState(true)
  const [analyticsError, setAnalyticsError]     = useState(null)

  const [questions, setQuestions]               = useState([])
  const [questionsLoading, setQuestionsLoading] = useState(true)
  const [questionsError, setQuestionsError]     = useState(false)

  // Drill-down modal state
  const [selectedStudentId, setSelectedStudentId] = useState(null)
  const [selectedTopic, setSelectedTopic]         = useState(null)

  useEffect(() => {
    let isMounted = true

    const fetchClassDetails = async () => {
      setClassLoading(true)
      setClassError(false)

      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error('No active session.')

        const data = await getClassById({ accessToken: session.access_token, classId: id })
        if (isMounted) {
          setClassData(data)
        }
      } catch {
        if (isMounted) {
          navigate(isTeacher ? '/teacher-dashboard' : '/student-dashboard', { replace: true })
        }
      } finally {
        if (isMounted) setClassLoading(false)
      }
    }

    const fetchAnalytics = async () => {
      if (!isTeacher) {
        setAnalyticsLoading(false)
        return
      }
      setAnalyticsLoading(true)
      setAnalyticsError(null)

      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error('No active session.')

        const data = await getClassAnalytics({ accessToken: session.access_token, classId: id })
        if (isMounted) {
          setAnalytics(data)
        }
      } catch (err) {
        if (isMounted) {
          setAnalyticsError(err.message || 'Could not load class diagnostics.')
        }
      } finally {
        if (isMounted) setAnalyticsLoading(false)
      }
    }

    const fetchQuestions = async () => {
      setQuestionsLoading(true)
      setQuestionsError(false)

      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error('No active session.')

        const data = await getClassQuestions({ accessToken: session.access_token, classId: id })
        if (isMounted) {
          setQuestions(data)
        }
      } catch (err) {
        if (isMounted) {
          setQuestionsError(err.message)
        }
      } finally {
        if (isMounted) setQuestionsLoading(false)
      }
    }

    fetchClassDetails()
    fetchAnalytics()
    fetchQuestions()

    return () => { isMounted = false }
  }, [id, isTeacher, navigate])

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F6F5F1' }}>
      <header className="px-6 py-4 flex items-center border-b" style={{ borderColor: '#E2DED8', backgroundColor: '#FDFCF9' }}>
        <Link
          to={isTeacher ? '/teacher-dashboard' : '/student-dashboard'}
          className="flex items-center gap-2 text-sm font-medium transition-colors duration-150"
          style={{ color: '#8A94A6' }}
          onMouseEnter={e => { e.currentTarget.style.color = '#16293B' }}
          onMouseLeave={e => { e.currentTarget.style.color = '#8A94A6' }}
        >
          <ArrowLeft size={16} />
          Back to Dashboard
        </Link>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-8 md:py-12 flex flex-col gap-10">

        {/* Class Details Section */}
        <section>
          {classError ? (
            <ErrorBanner>Could not load class details.</ErrorBanner>
          ) : classLoading ? (
            <SkeletonBlock height="120px" radius="1rem" />
          ) : classData ? (
            isTeacher ? (
              <ClassCodeDisplay
                name={classData.name}
                subject={classData.subject}
                code={classData.class_code}
              />
            ) : (
              <div
                className="w-full rounded-2xl p-8 border"
                style={{ backgroundColor: '#FDFCF9', borderColor: '#E2DED8' }}
              >
                <h1 className="font-display text-3xl font-semibold mb-1" style={{ color: '#16293B' }}>
                  {classData.name}
                </h1>
                <p className="text-sm font-medium mb-3" style={{ color: '#8A94A6' }}>
                  {classData.subject}
                </p>
                <p className="text-sm" style={{ color: '#26313D' }}>
                  Taught by <span className="font-semibold">{classData.teacher_name ?? 'your teacher'}</span>
                </p>
              </div>
            )
          ) : null}
        </section>

        {/* Teacher Diagnostic Sections (F5) */}
        {isTeacher && (
          <>
            {/* Overview Stats */}
            <section aria-label="Class overview">
              {analyticsError ? (
                <ErrorBanner>{analyticsError}</ErrorBanner>
              ) : analyticsLoading ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <SkeletonBlock height="104px" radius="0.75rem" />
                  <SkeletonBlock height="104px" radius="0.75rem" />
                  <SkeletonBlock height="104px" radius="0.75rem" />
                  <SkeletonBlock height="104px" radius="0.75rem" />
                </div>
              ) : (
                <ClassOverviewStats overview={analytics?.overview} />
              )}
            </section>

            {/* Gap Heatmap */}
            <section aria-label="Class gap heatmap">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold" style={{ color: '#16293B' }}>
                  Class gap heatmap
                </h2>
              </div>

              {analyticsLoading ? (
                <SkeletonBlock height="220px" radius="1rem" />
              ) : analyticsError ? (
                <ErrorBanner>Could not load gap heatmap.</ErrorBanner>
              ) : (
                <GapHeatmap
                  topics={analytics?.topics || []}
                  students={analytics?.students || []}
                  onSelectStudent={studentId => setSelectedStudentId(studentId)}
                  onSelectTopic={topic => setSelectedTopic(topic)}
                />
              )}
            </section>

            {/* AI Summary Report */}
            <section aria-label="AI Class Summary Report">
              <AiSummaryReport
                classId={id}
                hasSubmissions={(analytics?.overview?.analyzed_submissions || 0) > 0}
              />
            </section>
          </>
        )}

        {/* Question Bank Section */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold" style={{ color: '#16293B' }}>
              Question bank
            </h2>
            {isTeacher && (
              <div className="flex items-center gap-2.5">
                <Button
                  variant="secondary"
                  onClick={() => navigate(`/class/${id}/insights`)}
                  className="py-2 px-4 text-xs"
                >
                  View insights
                </Button>
                <Button onClick={() => navigate(`/class/${id}/create-question`)} className="py-2 px-4 text-xs">
                  Add question
                </Button>
              </div>
            )}
          </div>

          {questionsError ? (
            <ErrorBanner>Could not load questions. Please try again later.</ErrorBanner>
          ) : questionsLoading ? (
            <div className="flex flex-col gap-3">
              <SkeletonBlock height="80px" radius="0.75rem" />
              <SkeletonBlock height="80px" radius="0.75rem" />
              <SkeletonBlock height="80px" radius="0.75rem" />
            </div>
          ) : questions.length > 0 ? (
            <div className="flex flex-col gap-3">
              {questions.map(q => (
                <QuestionCard key={q.id} {...q} contentPreview={q.content} />
              ))}
            </div>
          ) : (
            <EmptyState
              heading="No questions yet"
              body={isTeacher
                ? 'Add your first question to start testing your students.'
                : 'Your teacher has not added any questions yet. Check back later.'}
            />
          )}
        </section>

      </main>

      {/* Drill-down Modals */}
      <StudentDrilldownModal
        classId={id}
        studentId={selectedStudentId}
        onClose={() => setSelectedStudentId(null)}
      />

      <TopicDrilldownModal
        classId={id}
        topic={selectedTopic}
        onClose={() => setSelectedTopic(null)}
        onSelectStudent={studentId => setSelectedStudentId(studentId)}
      />
    </div>
  )
}
