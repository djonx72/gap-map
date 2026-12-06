import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import ProtectedRoute from './components/auth/ProtectedRoute.jsx'
import LoginPage from './pages/LoginPage.jsx'
import SignupPage from './pages/SignupPage.jsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx'
import ResetPasswordPage from './pages/ResetPasswordPage.jsx'
import TeacherDashboardPage from './pages/TeacherDashboardPage.jsx'
import StudentDashboardPage from './pages/StudentDashboardPage.jsx'
import CreateClassPage from './pages/CreateClassPage.jsx'
import ClassDashboardPage from './pages/ClassDashboardPage.jsx'
import ClassInsightsPage from './pages/ClassInsightsPage.jsx'
import StudentInsightsPage from './pages/StudentInsightsPage.jsx'
import TopicInsightsPage from './pages/TopicInsightsPage.jsx'
import CreateQuestionPage from './pages/CreateQuestionPage.jsx'
import StudentClassView from './pages/StudentClassView.jsx'
import QuizPage from './pages/QuizPage.jsx'
import QuizResults from './pages/QuizResults.jsx'

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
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
            <ProtectedRoute>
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
          path="/student/class/:id"
          element={
            <ProtectedRoute allowedRole="student">
              <StudentClassView />
            </ProtectedRoute>
          }
        />
        <Route
          path="/student/class/:id/quiz"
          element={
            <ProtectedRoute allowedRole="student">
              <QuizPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/student/class/:id/results"
          element={
            <ProtectedRoute allowedRole="student">
              <QuizResults />
            </ProtectedRoute>
          }
        />
      </Routes>
    </AuthProvider>
  )
}
