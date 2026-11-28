import { Suspense, lazy, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "@/components/AuthProvider";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { AppShell } from "@/components/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { LandingOverviewPage } from "@/pages/LandingOverviewPage";
import { LoginPage } from "@/pages/LoginPage";
import { SecurityLimitationsPage } from "@/pages/SecurityLimitationsPage";
import { SecuritySettingsPage } from "@/pages/SecuritySettingsPage";
import { UnauthorizedPage } from "@/pages/UnauthorizedPage";

// Lazy-load role portals and analytics workspaces for smaller initial bundle chunks
const AdminAnalyticsPage = lazy(() =>
  import("@/pages/admin/AdminAnalyticsPage").then((m) => ({ default: m.AdminAnalyticsPage })),
);
const AdminAuditLogsPage = lazy(() =>
  import("@/pages/admin/AdminAuditLogsPage").then((m) => ({ default: m.AdminAuditLogsPage })),
);
const AdminCourseDetailPage = lazy(() =>
  import("@/pages/admin/AdminCourseDetailPage").then((m) => ({ default: m.AdminCourseDetailPage })),
);
const AdminCoursesPage = lazy(() =>
  import("@/pages/admin/AdminCoursesPage").then((m) => ({ default: m.AdminCoursesPage })),
);
const AdminDashboardPage = lazy(() =>
  import("@/pages/admin/AdminDashboardPage").then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminExamDetailPage = lazy(() =>
  import("@/pages/admin/AdminExamDetailPage").then((m) => ({ default: m.AdminExamDetailPage })),
);
const AdminExamsPage = lazy(() =>
  import("@/pages/admin/AdminExamsPage").then((m) => ({ default: m.AdminExamsPage })),
);
const AdminProctoringPage = lazy(() =>
  import("@/pages/admin/AdminProctoringPage").then((m) => ({ default: m.AdminProctoringPage })),
);
const AdminSystemHealthPage = lazy(() =>
  import("@/pages/admin/AdminSystemHealthPage").then((m) => ({ default: m.AdminSystemHealthPage })),
);
const AdminUsersPage = lazy(() =>
  import("@/pages/admin/AdminUsersPage").then((m) => ({ default: m.AdminUsersPage })),
);

const TeacherAssignmentDetailPage = lazy(() =>
  import("@/pages/teacher/TeacherAssignmentDetailPage").then((m) => ({
    default: m.TeacherAssignmentDetailPage,
  })),
);
const TeacherAssignmentsPage = lazy(() =>
  import("@/pages/teacher/TeacherAssignmentsPage").then((m) => ({
    default: m.TeacherAssignmentsPage,
  })),
);
const TeacherCourseDetailPage = lazy(() =>
  import("@/pages/teacher/TeacherCourseDetailPage").then((m) => ({
    default: m.TeacherCourseDetailPage,
  })),
);
const TeacherCoursesPage = lazy(() =>
  import("@/pages/teacher/TeacherCoursesPage").then((m) => ({ default: m.TeacherCoursesPage })),
);
const TeacherDashboardPage = lazy(() =>
  import("@/pages/teacher/TeacherDashboardPage").then((m) => ({ default: m.TeacherDashboardPage })),
);
const TeacherExamEditorPage = lazy(() =>
  import("@/pages/teacher/TeacherExamEditorPage").then((m) => ({ default: m.TeacherExamEditorPage })),
);
const TeacherExamsPage = lazy(() =>
  import("@/pages/teacher/TeacherExamsPage").then((m) => ({ default: m.TeacherExamsPage })),
);

const StudentAssignmentDetailPage = lazy(() =>
  import("@/pages/student/StudentAssignmentDetailPage").then((m) => ({
    default: m.StudentAssignmentDetailPage,
  })),
);
const StudentAssignmentsPage = lazy(() =>
  import("@/pages/student/StudentAssignmentsPage").then((m) => ({
    default: m.StudentAssignmentsPage,
  })),
);
const StudentCourseDetailPage = lazy(() =>
  import("@/pages/student/StudentCourseDetailPage").then((m) => ({
    default: m.StudentCourseDetailPage,
  })),
);
const StudentCoursesPage = lazy(() =>
  import("@/pages/student/StudentCoursesPage").then((m) => ({ default: m.StudentCoursesPage })),
);
const StudentDashboardPage = lazy(() =>
  import("@/pages/student/StudentDashboardPage").then((m) => ({ default: m.StudentDashboardPage })),
);
const StudentExamHistoryPage = lazy(() =>
  import("@/pages/student/StudentExamHistoryPage").then((m) => ({
    default: m.StudentExamHistoryPage,
  })),
);
const StudentExamPreflightPage = lazy(() =>
  import("@/pages/student/StudentExamPreflightPage").then((m) => ({
    default: m.StudentExamPreflightPage,
  })),
);
const StudentExamTakingPage = lazy(() =>
  import("@/pages/student/StudentExamTakingPage").then((m) => ({ default: m.StudentExamTakingPage })),
);
const StudentExamsPage = lazy(() =>
  import("@/pages/student/StudentExamsPage").then((m) => ({ default: m.StudentExamsPage })),
);
const StudentResultDetailPage = lazy(() =>
  import("@/pages/student/StudentResultDetailPage").then((m) => ({
    default: m.StudentResultDetailPage,
  })),
);
const StudentResultsPage = lazy(() =>
  import("@/pages/student/StudentResultsPage").then((m) => ({ default: m.StudentResultsPage })),
);
const AcademicCalendarPage = lazy(() =>
  import("@/pages/AcademicCalendarPage").then((m) => ({ default: m.AcademicCalendarPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-56 w-full" />
    </div>
  );
}

function KeyedSuspense({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <Suspense key={location.pathname} fallback={<RouteLoadingFallback />}>
      {children}
    </Suspense>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <AppShell>
                <KeyedSuspense>
                  <Routes>
                    <Route path="/" element={<LandingOverviewPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/unauthorized" element={<UnauthorizedPage />} />
                    <Route path="/security" element={<SecurityLimitationsPage />} />

                    <Route
                      path="/settings/security"
                      element={
                        <ProtectedRoute allowPasswordChangePending>
                          <SecuritySettingsPage />
                        </ProtectedRoute>
                      }
                    />

                    {/* Admin Routes */}
                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminDashboardPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/courses"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminCoursesPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/calendar"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AcademicCalendarPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/courses/:id"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminCourseDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/exams"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminExamsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/exams/:id"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminExamDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/proctoring"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminProctoringPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/analytics"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminAnalyticsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/system-health"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminSystemHealthPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/users"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminUsersPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/audit-logs"
                      element={
                        <ProtectedRoute allowedRoles={["ADMIN"]}>
                          <AdminAuditLogsPage />
                        </ProtectedRoute>
                      }
                    />

                    {/* Teacher Routes */}
                    <Route
                      path="/teacher"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <TeacherDashboardPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/teacher/calendar"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <AcademicCalendarPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/teacher/courses"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <TeacherCoursesPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/teacher/courses/:id"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <TeacherCourseDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/teacher/assignments"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <TeacherAssignmentsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/teacher/assignments/:id"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <TeacherAssignmentDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/teacher/exams"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <TeacherExamsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/teacher/exams/:id"
                      element={
                        <ProtectedRoute allowedRoles={["TEACHER"]}>
                          <TeacherExamEditorPage />
                        </ProtectedRoute>
                      }
                    />

                    {/* Student Routes */}
                    <Route
                      path="/student"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentDashboardPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/calendar"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <AcademicCalendarPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/courses"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentCoursesPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/courses/:id"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentCourseDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/assignments"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentAssignmentsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/assignments/:id"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentAssignmentDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/exams"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentExamsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/exams/:examId/preflight"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentExamPreflightPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/exams/:examId/history"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentExamHistoryPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/exams/:examId/attempt/:attemptId"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentExamTakingPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/results"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentResultsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/results/:examId"
                      element={
                        <ProtectedRoute allowedRoles={["STUDENT"]}>
                          <StudentResultDetailPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </KeyedSuspense>
              </AppShell>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
