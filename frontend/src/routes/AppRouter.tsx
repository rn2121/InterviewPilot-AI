import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthLoadingScreen } from '@/components/common/AuthLoadingScreen';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { PageSkeleton } from '@/components/common/States';
import { AppLayout } from '@/layouts/AppLayout';
import { AdminLayout } from '@/layouts/AdminLayout';
import { useAuthStore } from '@/store/authStore';
import {
  canAccessAdminPath,
  getDefaultAdminLandingPath,
  isAdminPortalRole,
  resolveAdminPostAuthDestination,
  resolvePostAuthDestination,
  sanitizeReturnPath,
} from '@/utils/authRedirect';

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
const CareerRoadmapPage = lazy(() => import('@/pages/CareerRoadmapPage'));
const WeekendContestPage = lazy(() => import('@/pages/WeekendContestPage'));
const ContestDetailPage = lazy(() => import('@/pages/ContestDetailPage'));

const DSAListPage = lazy(() => import('@/pages/dsa/DSAListPage'));
const DSAWorkspacePage = lazy(() => import('@/pages/dsa/DSAWorkspacePage'));

const SystemDesignHubPage = lazy(
  () => import('@/pages/system-design/SystemDesignHubPage')
);
const LLDDashboardPage = lazy(() => import('@/pages/system-design/LLDDashboardPage'));
const LLDConceptsPage = lazy(() => import('@/pages/system-design/lld/LLDConceptsPage'));
const LLDInterviewPrepPage = lazy(() => import('@/pages/system-design/lld/LLDInterviewPrepPage'));
const LLDExamplesPage = lazy(() => import('@/pages/system-design/lld/LLDExamplesPage'));
const LLDExampleDetailPage = lazy(() => import('@/pages/system-design/lld/LLDExampleDetailPage'));
const LLDPracticePage = lazy(() => import('@/pages/system-design/lld/LLDPracticePage'));
const HLDDashboardPage = lazy(() => import('@/pages/system-design/HLDDashboardPage'));
const HLDConceptsPage = lazy(() => import('@/pages/system-design/hld/HLDConceptsPage'));
const HLDInterviewPrepPage = lazy(() => import('@/pages/system-design/hld/HLDInterviewPrepPage'));
const HLDExamplesPage = lazy(() => import('@/pages/system-design/hld/HLDExamplesPage'));
const HLDExampleDetailPage = lazy(() => import('@/pages/system-design/hld/HLDExampleDetailPage'));
const HLDPracticePage = lazy(() => import('@/pages/system-design/hld/HLDPracticePage'));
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
const UnifiedInterviewWorkspacePage = lazy(
  () => import('@/pages/mock-interview/UnifiedInterviewWorkspacePage')
);
const DSAMockInterviewLivePage = lazy(
  () => import('@/pages/mock-interview/DSAMockInterviewLivePage')
);
const MockInterviewReportPage = lazy(
  () => import('@/pages/mock-interview/MockInterviewReportPage')
);
const ManagerialPrepPage = lazy(
  () => import('@/pages/mock-interview/managerial/ManagerialPrepPage')
);
const ManagerialLivePage = lazy(
  () => import('@/pages/mock-interview/managerial/ManagerialLivePage')
);
const ManagerialReportPage = lazy(
  () => import('@/pages/mock-interview/managerial/ManagerialReportPage')
);

const ResumeStudioPage = lazy(() => import('@/pages/resume-studio/ResumeStudioPage'));
const ResumeAnalyzePage = lazy(() => import('@/pages/resume-studio/ResumeAnalyzePage'));
const ResumeTemplatesPage = lazy(() => import('@/pages/resume-studio/ResumeTemplatesPage'));
const ResumeJdMatchPage = lazy(() => import('@/pages/resume-studio/ResumeJdMatchPage'));
const ResumeBuilderPage = lazy(() => import('@/pages/resume-studio/ResumeBuilderPage'));

const ActivityPage = lazy(() => import('@/pages/ActivityPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const BookmarksPage = lazy(() => import('@/pages/BookmarksPage'));
const PricingPage = lazy(() => import('@/pages/PricingPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const PortalSelectPage = lazy(() => import('@/pages/admin/PortalSelectPage'));
const AdminLoginPage = lazy(() => import('@/pages/admin/AdminLoginPage'));
const AdminDashboardPage = lazy(() => import('@/pages/admin/AdminDashboardPage'));
const AdminSystemHealthPage = lazy(() => import('@/pages/admin/AdminSystemHealthPage'));
const AdminUsersPage = lazy(() => import('@/pages/admin/AdminUsersPage'));
const AdminUserDetailPage = lazy(() => import('@/pages/admin/AdminUserDetailPage'));
const AdminRolesPage = lazy(() => import('@/pages/admin/AdminRolesPage'));
const AdminContentPage = lazy(() => import('@/pages/admin/AdminContentPage'));
const AdminContestsPage = lazy(() => import('@/pages/admin/AdminContestsPage'));
const AdminBillingPage = lazy(() => import('@/pages/admin/AdminBillingPage'));
const AdminSupportPage = lazy(() => import('@/pages/admin/AdminSupportPage'));
const AdminAnalyticsPage = lazy(() => import('@/pages/admin/AdminAnalyticsPage'));
const AdminAuditAndSettingsPage = lazy(() => import('@/pages/admin/AdminAuditAndSettingsPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

/**
 * Customer-facing protected route guard (`UserProtectedRoute`).
 * Requires valid authentication; preserves requested path in router state and
 * redirects unauthenticated visitors to `/login`.
 */
function UserProtectedRoute({ children }: { children: React.ReactNode }) {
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

/**
 * Administrator Portal protected route guard (`AdminProtectedRoute`).
 * - Redirects unauthenticated visitors to `/admin/login` (preserving `/admin/...` deep link).
 * - Blocks normal `USER` accounts and redirects them to `/dashboard`.
 * - Enforces module-level role restrictions matching backend `@PreAuthorize` rules.
 */
function AdminProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: string[];
}) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthHydrating = useAuthStore((s) => s.isAuthHydrating);
  const user = useAuthStore((s) => s.user);
  const storeRoles = useAuthStore((s) => s.roles);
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
        to="/admin/login"
        replace
        state={requestedPath ? { from: requestedPath } : undefined}
      />
    );
  }

  const roles = user.roles ?? storeRoles ?? [];
  if (!isAdminPortalRole(roles)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const hasAllowedRole = allowedRoles.some((r) => roles.includes(r));
    if (!hasAllowedRole) {
      return <Navigate to={getDefaultAdminLandingPath(roles)} replace />;
    }
  } else if (!canAccessAdminPath(location.pathname, roles)) {
    return <Navigate to={getDefaultAdminLandingPath(roles)} replace />;
  }

  return <>{children}</>;
}

/**
 * Guard for `/admin/login`.
 * Redirects already-authenticated administrators straight to their permitted Admin module,
 * while letting unauthenticated users (or customer accounts needing to switch) render `/admin/login`.
 */
function AdminPublicRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthHydrating = useAuthStore((s) => s.isAuthHydrating);
  const user = useAuthStore((s) => s.user);
  const storeRoles = useAuthStore((s) => s.roles);
  const location = useLocation();

  if (isAuthHydrating) {
    return <AuthLoadingScreen />;
  }

  if (isAuthenticated && user) {
    const roles = user.roles ?? storeRoles ?? [];
    if (isAdminPortalRole(roles)) {
      const state = location.state as { from?: string } | null;
      const target = resolveAdminPostAuthDestination({
        requestedFrom: state?.from,
        roles,
      });
      return <Navigate to={target} replace />;
    }
  }

  return <>{children}</>;
}

function HomeRedirect() {
  const user = useAuthStore((s) => s.user);
  const storeRoles = useAuthStore((s) => s.roles);
  const roles = user?.roles ?? storeRoles ?? [];
  return (
    <Navigate
      to={isAdminPortalRole(roles) ? getDefaultAdminLandingPath(roles) : '/dashboard'}
      replace
    />
  );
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
    const availablePortals = useAuthStore.getState().availablePortals;
    const target = resolvePostAuthDestination({
      requestedFrom: state?.from,
      onboardingCompleted: user.onboardingCompleted,
      roles: user.roles,
      availablePortals,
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
              <UserProtectedRoute>
                <OnboardingPage />
              </UserProtectedRoute>
            }
          />

          {/* Dedicated Full-Screen Video Interview Rooms (Protected by UserProtectedRoute) */}
          <Route
            path="/mock-interview/dsa/live"
            element={
              <UserProtectedRoute>
                <RouteErrorBoundary sectionLabel="DSA Live Interview">
                  <DSAMockInterviewLivePage />
                </RouteErrorBoundary>
              </UserProtectedRoute>
            }
          />
          <Route
            path="/mock-interview/live/:interviewId"
            element={
              <UserProtectedRoute>
                <RouteErrorBoundary sectionLabel="Real-Time AI Mock Interview">
                  <UnifiedInterviewWorkspacePage />
                </RouteErrorBoundary>
              </UserProtectedRoute>
            }
          />
          <Route
            path="/mock-interview/live"
            element={
              <UserProtectedRoute>
                <RouteErrorBoundary sectionLabel="AI Mock Interview">
                  <MockInterviewLivePage />
                </RouteErrorBoundary>
              </UserProtectedRoute>
            }
          />
          <Route
            path="/mock-interview/managerial/live/:interviewId"
            element={
              <UserProtectedRoute>
                <RouteErrorBoundary sectionLabel="Managerial Interview">
                  <ManagerialLivePage />
                </RouteErrorBoundary>
              </UserProtectedRoute>
            }
          />

          {/* Dedicated Full-Screen Locked Contest Mode (Hides Normal Sidebar & Topbar Navigation) */}
          <Route
            path="/contests/:contestId/arena"
            element={
              <UserProtectedRoute>
                <RouteErrorBoundary sectionLabel="Weekly Contest Arena">
                  <ContestDetailPage lockedMode />
                </RouteErrorBoundary>
              </UserProtectedRoute>
            }
          />

          {/* Role-Aware Dual-Portal Selector (Founder / Full Admin Only) */}
          <Route
            path="/portal-select"
            element={
              <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                <PortalSelectPage />
              </AdminProtectedRoute>
            }
          />

          {/* Dedicated Administrator Login Route (Completely Separate from Customer Login) */}
          <Route
            path="/admin/login"
            element={
              <AdminPublicRoute>
                <AdminLoginPage />
              </AdminPublicRoute>
            }
          />

          {/* Dedicated Separate Enterprise Admin Panel Experience */}
          <Route
            path="/admin"
            element={
              <AdminProtectedRoute>
                <AdminLayout />
              </AdminProtectedRoute>
            }
          >
            <Route index element={<AdminDashboardPage />} />
            <Route
              path="users"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'SUPPORT']}>
                  <AdminUsersPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="users/:id"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'SUPPORT']}>
                  <AdminUserDetailPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="roles"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                  <AdminRolesPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="content"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER']}>
                  <AdminContentPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="content/aptitude"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER']}>
                  <AdminContentPage defaultDomain="aptitude" />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="content/subjects"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER']}>
                  <AdminContentPage defaultDomain="subjects" />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="content/dsa"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER']}>
                  <AdminContentPage defaultDomain="dsa" />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="content/roadmaps"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER']}>
                  <AdminContentPage defaultDomain="roadmaps" />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="content/resume-templates"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER']}>
                  <AdminContentPage defaultDomain="resume-templates" />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="contests"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER']}>
                  <AdminContestsPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="payments"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                  <AdminBillingPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="subscriptions"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                  <AdminBillingPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="coupons"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                  <AdminBillingPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="support"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN', 'SUPPORT']}>
                  <AdminSupportPage />
                </AdminProtectedRoute>
              }
            />
            <Route path="analytics" element={<AdminAnalyticsPage />} />
            <Route
              path="audit-logs"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                  <AdminAuditAndSettingsPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="system-health"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                  <AdminSystemHealthPage />
                </AdminProtectedRoute>
              }
            />
            <Route
              path="settings"
              element={
                <AdminProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']}>
                  <AdminAuditAndSettingsPage />
                </AdminProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Route>

          {/* Main Unified Customer SaaS Workspace */}
          <Route
            path="/"
            element={
              <UserProtectedRoute>
                <AppLayout />
              </UserProtectedRoute>
            }
          >
            <Route index element={<HomeRedirect />} />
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

            {/* Learning Hub, Career Roadmap & Weekend Contests */}
            <Route path="career-roadmap" element={<CareerRoadmapPage />} />
            <Route path="contests" element={<WeekendContestPage />} />
            <Route path="contests/:contestId" element={<ContestDetailPage />} />
            <Route path="learning-hub" element={<LearningHubPage />} />

            {/* DSA Practice */}
            <Route path="dsa" element={<DSAListPage />} />
            <Route path="dsa/:problemId" element={<DSAWorkspacePage />} />

            {/* System Design (Dedicated LLD & HLD Tracks) */}
            <Route path="system-design" element={<SystemDesignHubPage />} />
            <Route path="system-design/lld" element={<LLDDashboardPage />} />
            <Route path="system-design/lld/concepts" element={<LLDConceptsPage />} />
            <Route path="system-design/lld/concepts/:conceptId" element={<LLDConceptsPage />} />
            <Route path="system-design/lld/interview-prep" element={<LLDInterviewPrepPage />} />
            <Route path="system-design/lld/interview-prep/:questionId" element={<LLDInterviewPrepPage />} />
            <Route path="system-design/lld/examples" element={<LLDExamplesPage />} />
            <Route path="system-design/lld/examples/:exampleId" element={<LLDExampleDetailPage />} />
            <Route path="system-design/lld/practice" element={<LLDPracticePage />} />
            <Route path="system-design/lld/topics/:topicId" element={<SystemDesignTopicPage />} />
            <Route path="system-design/lld/problems/:problemId" element={<LLDProblemDetailPage />} />
            <Route path="system-design/hld" element={<HLDDashboardPage />} />
            <Route path="system-design/hld/concepts" element={<HLDConceptsPage />} />
            <Route path="system-design/hld/concepts/:conceptId" element={<HLDConceptsPage />} />
            <Route path="system-design/hld/interview-prep" element={<HLDInterviewPrepPage />} />
            <Route path="system-design/hld/interview-prep/:questionId" element={<HLDInterviewPrepPage />} />
            <Route path="system-design/hld/examples" element={<HLDExamplesPage />} />
            <Route path="system-design/hld/examples/:exampleId" element={<HLDExampleDetailPage />} />
            <Route path="system-design/hld/practice" element={<HLDPracticePage />} />
            <Route path="system-design/hld/topics/:topicId" element={<SystemDesignTopicPage />} />
            <Route path="system-design/hld/problems/:problemId" element={<HLDProblemDetailPage />} />

            {/* AI Mock Interview */}
            <Route path="mock-interview" element={<MockInterviewDashboardPage />} />
            <Route path="mock-interview/configure" element={<MockInterviewConfigPage />} />
            <Route path="mock-interview/dsa/configure" element={<MockInterviewConfigPage />} />
            <Route path="mock-interview/report/:reportId" element={<MockInterviewReportPage />} />
            <Route path="mock-interview/managerial" element={<ManagerialPrepPage />} />
            <Route
              path="mock-interview/managerial/report/:reportId"
              element={<ManagerialReportPage />}
            />

            {/* AI Resume Studio */}
            <Route path="resume-studio" element={<ResumeStudioPage />} />
            <Route path="resume-studio/analyze" element={<ResumeAnalyzePage />} />
            <Route path="resume-studio/templates" element={<ResumeTemplatesPage />} />
            <Route path="resume-studio/jd-match" element={<ResumeJdMatchPage />} />
            <Route path="resume-studio/builder/:resumeId" element={<ResumeBuilderPage />} />

            {/* Workspace Utilities */}
            <Route path="activity" element={<ActivityPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="bookmarks" element={<BookmarksPage />} />
            <Route path="pricing" element={<PricingPage />} />
            <Route path="settings" element={<SettingsPage />} />

            {/* Catch-all inside workspace */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
