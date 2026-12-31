import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import ProtectedRoute from './components/auth/ProtectedRoute.jsx'
import Spinner from './components/common/Spinner.jsx'
import { ToastProvider, RouteProgressProvider, RouteProgressTrigger } from './components/feedback/index.js'
import RouteTransitionBoundary from './components/motion/RouteTransitionBoundary.jsx'

const LandingPage          = lazy(() => import('./pages/LandingPage.jsx'))
const PrivacyPage          = lazy(() => import('./pages/PrivacyPage.jsx'))
const LoginPage            = lazy(() => import('./pages/LoginPage.jsx'))
const SignupPage           = lazy(() => import('./pages/SignupPage.jsx'))
const ForgotPasswordPage   = lazy(() => import('./pages/ForgotPasswordPage.jsx'))
const ResetPasswordPage    = lazy(() => import('./pages/ResetPasswordPage.jsx'))
const TeacherDashboardPage = lazy(() => import('./pages/TeacherDashboardPage.jsx'))
const StudentDashboardPage = lazy(() => import('./pages/StudentDashboardPage.jsx'))
const StudentProfilePage   = lazy(() => import('./pages/StudentProfilePage.jsx'))
const PracticePage         = lazy(() => import('./pages/PracticePage.jsx'))
const CreateClassPage      = lazy(() => import('./pages/CreateClassPage.jsx'))
const ClassDashboardPage   = lazy(() => import('./pages/ClassDashboardPage.jsx'))
const ClassInsightsPage    = lazy(() => import('./pages/ClassInsightsPage.jsx'))
const StudentInsightsPage  = lazy(() => import('./pages/StudentInsightsPage.jsx'))
const TopicInsightsPage    = lazy(() => import('./pages/TopicInsightsPage.jsx'))
const CreateQuestionPage   = lazy(() => import('./pages/CreateQuestionPage.jsx'))
const QuizEditorPage       = lazy(() => import('./pages/QuizEditorPage.jsx'))
const StudentClassView     = lazy(() => import('./pages/StudentClassView.jsx'))
const QuizPage             = lazy(() => import('./pages/QuizPage.jsx'))
const QuizResults          = lazy(() => import('./pages/QuizResults.jsx'))
const DiagnosticFlowPage   = lazy(() => import('./pages/DiagnosticFlowPage.jsx'))
const MotionGalleryPage    = import.meta.env.DEV
  ? lazy(() => import('./pages/MotionGalleryPage.jsx'))
  : null

function RouteFallback() {
  return (
    <div
      className="min-h-screen flex items-center justify-center bg-paper"
      role="status"
      aria-label="Loading page…"
    >
      <RouteProgressTrigger />
      <Spinner color="amber" size={28} />
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <RouteProgressProvider>
          <RouteTransitionBoundary>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="/create-class"
            element={
              <ProtectedRoute allowedRole="teacher">
                <CreateClassPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/class/:id"
            element={
              <ProtectedRoute allowedRole="teacher">
                <ClassDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/class/:classId/insights"
            element={
              <ProtectedRoute allowedRole="teacher">
                <ClassInsightsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/class/:classId/insights/students/:studentId"
            element={
              <ProtectedRoute allowedRole="teacher">
                <StudentInsightsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/class/:classId/insights/topic"
            element={
              <ProtectedRoute allowedRole="teacher">
                <TopicInsightsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/class/:id/create-question"
            element={
              <ProtectedRoute allowedRole="teacher">
                <CreateQuestionPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/class/:classId/quizzes/:quizId"
            element={
              <ProtectedRoute allowedRole="teacher">
                <QuizEditorPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher-dashboard"
            element={
              <ProtectedRoute allowedRole="teacher">
                <TeacherDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student-dashboard"
            element={
              <ProtectedRoute allowedRole="student">
                <StudentDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute allowedRole="student">
                <StudentProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/practice"
            element={
              <ProtectedRoute allowedRole="student">
                <PracticePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/practice/:sessionId"
            element={
              <ProtectedRoute allowedRole="student">
                <PracticePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/class/:id"
            element={
              <ProtectedRoute allowedRole="student">
                <StudentClassView />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/class/:classId/quiz/:quizId"
            element={
              <ProtectedRoute allowedRole="student">
                <QuizPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/class/:classId/quiz/:quizId/results"
            element={
              <ProtectedRoute allowedRole="student">
                <QuizResults />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/class/:classId/quiz/:quizId/follow-up/:sessionId"
            element={
              <ProtectedRoute allowedRole="student">
                <DiagnosticFlowPage />
              </ProtectedRoute>
            }
          />
          {import.meta.env.DEV && MotionGalleryPage && (
            <Route path="/__motion" element={<MotionGalleryPage />} />
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </RouteTransitionBoundary>
        </RouteProgressProvider>
      </ToastProvider>
    </AuthProvider>
  )
}
