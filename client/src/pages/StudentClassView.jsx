import { useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import DashboardNav from '../components/dashboard/DashboardNav.jsx'
import BackLink from '../components/common/BackLink.jsx'
import Button from '../components/common/Button.jsx'
import SkeletonBlock from '../components/common/SkeletonBlock.jsx'
import ErrorBanner from '../components/common/ErrorBanner.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { getClassById } from '../services/classApi.js'
import { getQuizQuestions, getSubmissionStatus } from '../services/submissionApi.js'

export default function StudentClassView() {
  const { id: classId } = useParams()
  const navigate = useNavigate()

  const loadClassData = useCallback(async () => {
    const [classRes, questionsRes, statusRes] = await Promise.all([
      getClassById({ classId }),
      getQuizQuestions({ classId }),
      getSubmissionStatus({ classId }),
    ])
    return {
      name: classRes.name,
      subject: classRes.subject,
      teacherName: classRes.teacher_name,
      questionCount: questionsRes.length,
      isCompleted: statusRes.completed,
    }
  }, [classId])

  const { data: classData, loading, error, reload: fetchClassData } = useAsync(loadClassData)

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <DashboardNav />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12 md:py-16">
        <BackLink to="/student-dashboard" className="mb-8">
          Back to dashboard
        </BackLink>

        {loading ? (
          <div>
            <SkeletonBlock className="h-10 w-1/3 mb-2" />
            <SkeletonBlock className="h-5 w-1/4 mb-10" />
            <SkeletonBlock className="h-6 w-1/5 mb-6" />
            <SkeletonBlock className="h-12 w-32 rounded-md" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-start gap-3">
            <ErrorBanner>{error}</ErrorBanner>
            <Button onClick={fetchClassData} variant="secondary">
              Try again
            </Button>
          </div>
        ) : classData ? (
          <div>
            <h1 className="font-display text-4xl md:text-5xl font-semibold mb-2 text-ink">
              {classData.name}
            </h1>
            <p className="text-lg mb-10 text-slate">
              {classData.subject} &middot; Taught by {classData.teacherName}
            </p>

            <div className="bg-white border border-border p-8 rounded-xl shadow-sm">
              <div className="mb-6">
                <p className="text-lg font-medium text-charcoal">
                  {classData.questionCount} questions
                </p>
              </div>

              {classData.isCompleted ? (
                <div className="flex flex-col items-start gap-4">
                  <div className="inline-flex items-center px-3 py-1.5 rounded-full text-sm font-semibold bg-sage-light text-sage">
                    Quiz completed
                  </div>
                  <Button
                    onClick={() => navigate(`/student/class/${classId}/results`)}
                    variant="secondary"
                  >
                    View your results
                  </Button>
                </div>
              ) : (
                <Button
                  onClick={() => navigate(`/student/class/${classId}/quiz`)}
                  variant="primary"
                >
                  Start quiz
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  )
}
