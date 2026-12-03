import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthLoadingScreen } from '@/components/common/AuthLoadingScreen';
import { PageSkeleton } from '@/components/common/States';
import { AppLayout } from '@/layouts/AppLayout';
import { useAuthStore } from '@/store/authStore';
import { resolvePostAuthDestination, sanitizeReturnPath } from '@/utils/authRedirect';

// Auth pages
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const SignupPage = lazy(() => import('@/pages/auth/SignupPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'));
const OnboardingPage = lazy(() => import('@/pages/auth/OnboardingPage'));

// Main App pages
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const AptitudeDashboardPage = lazy(() => import('@/pages/aptitude/AptitudeDashboardPage'));
const AptitudeTopicsPage = lazy(() => import('@/pages/aptitude/AptitudeTopicsPage'));
const AptitudeTestsPage = lazy(() => import('@/pages/aptitude/AptitudeTestsPage'));
const AptitudeTestDetailsPage = lazy(() => import('@/pages/aptitude/AptitudeTestDetailsPage'));
const AptitudeInstructionsPage = lazy(() => import('@/pages/aptitude/AptitudeInstructionsPage'));
const AptitudeAttemptPage = lazy(() => import('@/pages/aptitude/AptitudeAttemptPage'));
const AptitudeResultsPage = lazy(() => import('@/pages/aptitude/AptitudeResultsPage'));

const CoreSubjectsListPage = lazy(() => import('@/pages/core-subjects/CoreSubjectsListPage'));
const CoreSubjectDetailPage = lazy(() => import('@/pages/core-subjects/CoreSubjectDetailPage'));

const LearningHubPage = lazy(() => import('@/pages/LearningHubPage'));
const CollegePrepPage = lazy(() => import('@/pages/CollegePrepPage'));

const DSAListPage = lazy(() => import('@/pages/dsa/DSAListPage'));
const DSAWorkspacePage = lazy(() => import('@/pages/dsa/DSAWorkspacePage'));

const SystemDesignHubPage = lazy(
  () => import('@/pages/system-design/SystemDesignHubPage')
);
const LLDDashboardPage = lazy(() => import('@/pages/system-design/LLDDashboardPage'));
const HLDDashboardPage = lazy(() => import('@/pages/system-design/HLDDashboardPage'));
const SystemDesignTopicPage = lazy(
  () => import('@/pages/system-design/SystemDesignTopicPage')
);
const LLDProblemDetailPage = lazy(
  () => import('@/pages/system-design/LLDProblemDetailPage')
);
const HLDProblemDetailPage = lazy(
  () => import('@/pages/system-design/HLDProblemDetailPage')
);

const MockInterviewDashboardPage = lazy(
  () => import('@/pages/mock-interview/MockInterviewDashboardPage')
);
const MockInterviewConfigPage = lazy(
  () => import('@/pages/mock-interview/MockInterviewConfigPage')
);
const MockInterviewLivePage = lazy(
  () => import('@/pages/mock-interview/MockInterviewLivePage')
);
const DSAMockInterviewLivePage = lazy(
  () => import('@/pages/mock-interview/DSAMockInterviewLivePage')
);
const MockInterviewReportPage = lazy(
  () => import('@/pages/mock-interview/MockInterviewReportPage')
);

const ActivityPage = lazy(() => import('@/pages/ActivityPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const BookmarksPage = lazy(() => import('@/pages/BookmarksPage'));
const PricingPage = lazy(() => import('@/pages/PricingPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const AdminPage = lazy(() => import('@/pages/AdminPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

/**
 * Centralized guard protecting all internal application routes.
 * Preserves the originally requested path in router state so users return
 * directly to their destination after authentication.
 */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthHydrating = useAuthStore((s) => s.isAuthHydrating);
  const user = useAuthStore((s) => s.user);
  const location = useLocation();

  if (isAuthHydrating) {
    return <AuthLoadingScreen />;
  }

  if (!isAuthenticated || !user) {
    const requestedPath = sanitizeReturnPath(
      `${location.pathname}${location.search}${location.hash}`
    );
    return (
      <Navigate
        to="/login"
        replace
        state={requestedPath ? { from: requestedPath } : undefined}
      />
    );
  }

  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const roles = user?.roles ?? [];
  if (!roles.includes('ADMIN') && !roles.includes('CONTENT_MANAGER')) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

/**
 * Centralized guard for Login & Signup pages.
 * Redirects already-authenticated users to their target page, Dashboard, or
 * Onboarding (if onboarding is incomplete).
 */
function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthHydrating = useAuthStore((s) => s.isAuthHydrating);
  const user = useAuthStore((s) => s.user);
  const location = useLocation();

  if (isAuthHydrating) {
    return <AuthLoadingScreen />;
  }

  if (isAuthenticated && user) {
    const state = location.state as { from?: string } | null;
    const target = resolvePostAuthDestination({
      requestedFrom: state?.from,
      onboardingCompleted: user.onboardingCompleted,
    });
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense
        fallback={
          <div className="min-h-screen bg-background p-8">
            <PageSkeleton />
          </div>
        }
      >
        <Routes>
          {/* Public Auth & Protected Onboarding Routes */}
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/signup"
            element={
              <PublicOnlyRoute>
                <SignupPage />
              </PublicOnlyRoute>
            }
          />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="/onboarding"
            element={
              <RequireAuth>
                <OnboardingPage />
              </RequireAuth>
            }
          />

          {/* Dedicated Full-Screen Video Interview Rooms (Protected by RequireAuth) */}
          <Route
            path="/mock-interview/dsa/live"
            element={
              <RequireAuth>
                <DSAMockInterviewLivePage />
              </RequireAuth>
            }
          />
          <Route
            path="/mock-interview/live"
            element={
              <RequireAuth>
                <MockInterviewLivePage />
              </RequireAuth>
            }
          />

          {/* Main Unified SaaS Workspace */}
          <Route
            path="/"
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />

            {/* Complete Aptitude Flow: Dashboard → Category → Topic → Test Listing → Details → Instructions → Live Test → Result */}
            <Route path="aptitude" element={<AptitudeDashboardPage />} />
            <Route path="aptitude/:categoryId" element={<AptitudeTopicsPage />} />
            <Route path="aptitude/:categoryId/topics" element={<AptitudeTopicsPage />} />
            <Route
              path="aptitude/:categoryId/topics/:topicId/tests"
              element={<AptitudeTestsPage />}
            />
            <Route path="aptitude/:categoryId/tests" element={<AptitudeTestsPage />} />
            <Route path="aptitude/test/:testId" element={<AptitudeTestDetailsPage />} />
            <Route
              path="aptitude/test/:testId/instructions"
              element={<AptitudeInstructionsPage />}
            />
            <Route path="aptitude/test/:testId/attempt" element={<AptitudeAttemptPage />} />
            <Route path="aptitude/results/:attemptId" element={<AptitudeResultsPage />} />

            {/* Core Subjects */}
            <Route path="core-subjects" element={<CoreSubjectsListPage />} />
            <Route path="core-subjects/:subjectId" element={<CoreSubjectDetailPage />} />

            {/* Learning Hub & College Prep */}
            <Route path="learning-hub" element={<LearningHubPage />} />
            <Route path="college-prep" element={<CollegePrepPage />} />

            {/* DSA Practice */}
            <Route path="dsa" element={<DSAListPage />} />
            <Route path="dsa/:problemId" element={<DSAWorkspacePage />} />

            {/* System Design (Dedicated LLD & HLD Tracks) */}
            <Route path="system-design" element={<SystemDesignHubPage />} />
            <Route path="system-design/lld" element={<LLDDashboardPage />} />
            <Route path="system-design/lld/topics/:topicId" element={<SystemDesignTopicPage />} />
            <Route path="system-design/lld/problems/:problemId" element={<LLDProblemDetailPage />} />
            <Route path="system-design/hld" element={<HLDDashboardPage />} />
            <Route path="system-design/hld/topics/:topicId" element={<SystemDesignTopicPage />} />
            <Route path="system-design/hld/problems/:problemId" element={<HLDProblemDetailPage />} />

            {/* AI Mock Interview */}
            <Route path="mock-interview" element={<MockInterviewDashboardPage />} />
            <Route path="mock-interview/configure" element={<MockInterviewConfigPage />} />
            <Route path="mock-interview/dsa/configure" element={<MockInterviewConfigPage />} />
            <Route path="mock-interview/report/:reportId" element={<MockInterviewReportPage />} />

            {/* Workspace Utilities */}
            <Route path="activity" element={<ActivityPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="bookmarks" element={<BookmarksPage />} />
            <Route path="pricing" element={<PricingPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route
              path="admin"
              element={
                <RequireAdmin>
                  <AdminPage />
                </RequireAdmin>
              }
            />

            {/* Catch-all inside workspace */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
