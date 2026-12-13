# InterviewPilot AI — Frontend-to-Backend Feature Mapping, Architecture & Database ER Specification

## 1. Existing Frontend Audit Summary (Phase 0)

- **Stack**: React 18, TypeScript 5.7, Vite 6, React Router 6, Zustand 5, TanStack Query 5, Radix UI, Tailwind CSS, Monaco Editor, Recharts, `@daily-co/daily-js`.
- **Total Frontend Routes**: 38 routes guarded centrally in `src/routes/AppRouter.tsx` (`RequireAuth`, `PublicOnlyRoute`, `AuthLoadingScreen`).
- **Mock/Local-Only Operations Replaced or Backed by Spring Boot**:
  - `useAuthStore` (`localStorage` / `sessionStorage` simulated login/signup/profile) -> `/api/v1/auth/**`, `/api/v1/users/me`, `/api/v1/onboarding`
  - `googleAuthService` (client-only GIS token -> userinfo) -> `POST /api/v1/auth/google` (server-side Google OIDC verification + JWT issuance)
  - `useAppStore` (`localStorage` progress, testAttempts, dsaSubmissions, interviewReports, bookmarks, activities, notifications, entitlements, payments) -> Domain REST endpoints with PostgreSQL persistence
  - `platformService` (in-memory mock datasets wrapped in `simulateLatency`) -> REST catalog & detail endpoints with pagination, filtering, and entitlement enforcement
  - `paymentService` / `usePaymentStore` (frontend demo simulator) -> Razorpay Java SDK `1.4.10` + `POST /api/v1/payments/orders`, `/verify`, `/webhooks/razorpay`, `/refunds`
  - `simulatedCodeExecutionService` / `DSAWorkspacePage` -> Judge0 CE provider abstraction behind `POST /api/v1/dsa/problems/{id}/run` & `/submit`
  - `interviewOrchestrator` / `conversationalInterviewerService` -> Backend `InterviewOrchestrator` + `LlmProvider` + WebSocket `/ws/interviews` + persisted 8-dimension reports
  - `server/avatarBackendServer.ts` (Node prototype) -> Native Spring Boot `TavusAvatarProvider` at `/api/v1/interviews/{interviewId}/avatar/**` (keeping legacy `/api/interviews/**` path alias for seamless frontend compatibility)

---

## 2. Complete Frontend-to-Backend Feature Mapping

| # | Frontend Route | Component | Backend API Endpoints | Auth / Role | Entitlement Required | External Provider |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `/signup` | `SignupPage.tsx` | `POST /api/v1/auth/signup`, `POST /api/v1/auth/verify-email` | Public | No | Email provider (SMTP/SES abstraction) |
| 2 | `/login` | `LoginPage.tsx`, `GoogleSignInButton.tsx` | `POST /api/v1/auth/login`, `POST /api/v1/auth/google`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout` | Public (refresh/logout require token) | No | Google OAuth2 / OIDC (`tokeninfo` / JWKS) |
| 3 | `/forgot-password`, `/reset-password` | `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx` | `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password` | Public | No | Email provider |
| 4 | `/onboarding` | `OnboardingPage.tsx` | `GET/POST /api/v1/onboarding` | `USER` | No | None |
| 5 | `/dashboard` | `DashboardPage.tsx` | `GET /api/v1/dashboard/overview` | `USER` | No (returns subscription & entitlement summary) | Redis cache (optional) |
| 6 | `/aptitude`, `/aptitude/:categoryId/**`, `/aptitude/test/:testId/**`, `/aptitude/results/:attemptId` | `AptitudeDashboardPage`, `AptitudeTopicsPage`, `AptitudeTestsPage`, `AptitudeTestDetailsPage`, `AptitudeInstructionsPage`, `AptitudeAttemptPage`, `AptitudeResultsPage` | `GET /api/v1/aptitude/categories`, `GET /api/v1/aptitude/topics`, `GET /api/v1/aptitude/tests`, `GET /api/v1/aptitude/tests/{testId}`, `POST /api/v1/aptitude/tests/{testId}/attempts`, `PUT /api/v1/aptitude/attempts/{attemptId}/answers`, `POST /api/v1/aptitude/attempts/{attemptId}/submit`, `GET /api/v1/aptitude/attempts/{attemptId}`, `GET /api/v1/aptitude/attempts` | `USER` | Yes for Tests 3–20 (`isFree=false`); Free for Tests 1–2 | None |
| 7 | `/core-subjects`, `/core-subjects/:subjectId` | `CoreSubjectsListPage`, `CoreSubjectDetailPage` | `GET /api/v1/subjects`, `GET /api/v1/subjects/{subjectId}`, `POST /api/v1/subjects/topics/{topicId}/progress` | `USER` | Yes for paid Core Subject Mock Tests (`core-*` with `isFree=false`) | None |
| 8 | `/learning-hub` | `LearningHubPage` | `GET /api/v1/learning/courses`, `GET /api/v1/learning/courses/{courseId}`, `POST /api/v1/learning/lessons/{lessonId}/complete` | `USER` | Configurable per course/lesson (`learning_lesson`) | S3 Storage (optional resources) |
| 9 | `/college-prep` | `CollegePrepPage` | `GET /api/v1/college/degrees`, `POST /api/v1/college/units/{unitId}/progress` | `USER` | Configurable per track (`college_prep`) | None |
| 10 | `/dsa`, `/dsa/:problemId` | `DSAListPage`, `DSAWorkspacePage` | `GET /api/v1/dsa/problems`, `GET /api/v1/dsa/problems/{problemId}`, `POST /api/v1/dsa/problems/{problemId}/run`, `POST /api/v1/dsa/problems/{problemId}/submit`, `GET /api/v1/dsa/submissions`, `POST /api/v1/dsa/problems/{problemId}/snapshots` | `USER` | Configurable per problem (`dsa_problem`); hidden tests NEVER exposed | Judge0 CE (`CodeExecutionProvider`) |
| 11 | `/system-design`, `/system-design/lld/**`, `/system-design/hld/**` | `SystemDesignHubPage`, `LLDDashboardPage`, `HLDDashboardPage`, `SystemDesignTopicPage`, `LLDProblemDetailPage`, `HLDProblemDetailPage` | `GET /api/v1/system-design/topics`, `GET /api/v1/system-design/topics/{id}`, `GET /api/v1/system-design/problems`, `GET /api/v1/system-design/problems/{id}`, `POST /api/v1/system-design/items/{id}/progress`, `POST /api/v1/system-design/problems/{id}/submissions` | `USER` | Configurable per item (`system_design_lld`, `system_design_hld`) | None |
| 12 | `/mock-interview`, `/mock-interview/configure`, `/mock-interview/live`, `/mock-interview/dsa/live`, `/mock-interview/report/:reportId` | `MockInterviewDashboardPage`, `MockInterviewConfigPage`, `MockInterviewLivePage`, `DSAMockInterviewLivePage`, `MockInterviewReportPage` | `POST /api/v1/interviews`, `GET /api/v1/interviews`, `GET /api/v1/interviews/{id}`, `POST /api/v1/interviews/{id}/turns`, `POST /api/v1/interviews/{id}/code-events`, `POST /api/v1/interviews/{id}/complete`, `GET /api/v1/interviews/{id}/report`, `GET /api/v1/reports`, `WS /ws/interviews`, `POST/GET/DELETE /api/v1/interviews/{id}/avatar/session`, `POST /api/v1/interviews/{id}/avatar/events` | `USER` | Yes (`mock_interview_session`: Pro subscription or `interviewCredits > 0`) | LLM Provider (OpenAI/Gemini configurable), Tavus CVI (Daily WebRTC) |
| 13 | `/pricing`, `PurchaseModal.tsx` | `PricingPage`, `PurchaseModal`, `LockedContentGate` | `GET /api/v1/subscriptions/plans`, `GET /api/v1/subscriptions/current`, `POST /api/v1/subscriptions/cancel`, `GET /api/v1/entitlements`, `GET /api/v1/entitlements/check`, `POST /api/v1/payments/coupons/validate`, `POST /api/v1/payments/orders`, `POST /api/v1/payments/orders/{orderId}/verify`, `GET /api/v1/payments/orders/{orderId}/status`, `POST /api/v1/payments/orders/{orderId}/cancel`, `POST /api/v1/payments/webhooks/razorpay`, `POST /api/v1/payments/{paymentId}/refund`, `GET /api/v1/payments/history` | `USER` (webhooks use HMAC signature, plans public) | No (grants entitlements) | Razorpay Java SDK `1.4.10` |
| 14 | `/bookmarks`, `/activity`, `/reports` | `BookmarksPage`, `ActivityPage`, `ReportsPage` | `GET/POST/DELETE /api/v1/bookmarks`, `GET /api/v1/activity`, `GET /api/v1/reports/summary`, `GET/PUT /api/v1/notifications` | `USER` | No | None |
| 15 | `/settings` | `SettingsPage` | `GET/PUT /api/v1/users/me`, `PUT /api/v1/users/me/preferences`, `POST /api/v1/users/me/avatar`, `GET /api/v1/users/me/sessions`, `DELETE /api/v1/users/me/sessions/{sessionId}` | `USER` | No | S3 Storage (avatar upload) |
| 16 | Admin Console APIs | Admin REST API | `/api/v1/admin/users/**`, `/api/v1/admin/plans/**`, `/api/v1/admin/coupons/**`, `/api/v1/admin/content/**`, `/api/v1/admin/payments`, `/api/v1/admin/subscriptions`, `/api/v1/admin/analytics/overview`, `/api/v1/admin/audit-logs` | `ADMIN` / `CONTENT_MANAGER` | No | None |

---

## 3. Authoritative Pricing & Coupon Matrix (Sourced from Existing Frontend)

| ID / Entitlement ID | Name | Price (INR) | Billing Cycle | Unlocks |
| --- | --- | --- | --- | --- |
| `plan-free` (`free-base`) | Starter Free | ₹0 | Free forever | 2 free tests/topic (94 tests), 1 complimentary AI Mock credit |
| `plan-pro-monthly` (`pro-monthly`) | InterviewPilot Pro | ₹799 | per month | All 846 paid Aptitude & Core mocks, unlimited AI mocks, LLD/HLD, Learning Hub |
| `pack-mock-interviews` (`interview-pack-5`) | AI Mock Interview 5-Pack | ₹499 | per pack | +5 non-expiring AI Mock Interview credits |
| `bundle-aptitude-all` (`aptitude-all-pass`) | Complete Aptitude Test Pass | ₹399 | one-time | All 846 paid Aptitude tests permanently |
| `apt-*-test-03..08` | Standard Aptitude Test | ₹29 | one-time | Individual test entitlement |
| `apt-*-test-09..14` | Intermediate Aptitude Test | ₹39 | one-time | Individual test entitlement |
| `apt-*-test-15..20` | Advanced Aptitude Test | ₹49 | one-time | Individual test entitlement |

**Coupons**: `PILOT10` (10%, min ₹29, max ₹100), `SAVE15` (₹15 off, min ₹39), `STUDENT20` (20%, min ₹49, max ₹150), `PRO100` (₹100 off, min ₹399), `WELCOME50` (₹50 off, min ₹29), plus expired `EXPIRED25` and inactive `INACTIVE10` for validation tests.

---

## 4. PostgreSQL Relational ER Diagram

```mermaid
erDiagram
    users ||--|| user_profiles : has
    users ||--|| user_preferences : has
    users ||--o{ user_roles : assigned
    roles ||--o{ user_roles : defines
    users ||--o{ refresh_tokens : holds
    users ||--o{ email_verification_tokens : verifies
    users ||--o{ password_reset_tokens : resets
    users ||--o{ user_sessions : tracks
    users ||--o{ onboarding_responses : completes

    users ||--o{ subscriptions : subscribes
    subscription_plans ||--o{ subscriptions : templates
    subscriptions ||--o{ subscription_history : logs
    users ||--o{ payments : initiates
    payments ||--o{ payment_attempts : attempts
    payments ||--o{ payment_events : receives_webhooks
    payments ||--o{ payment_refunds : refunds
    payments ||--o| invoices : generates
    coupons ||--o{ coupon_redemptions : redeemed_in
    payments ||--o| coupon_redemptions : applies
    users ||--o{ entitlements : owns
    entitlements ||--o{ entitlement_history : audits

    aptitude_categories ||--o{ aptitude_topics : contains
    aptitude_topics ||--o{ aptitude_tests : groups
    aptitude_tests ||--o{ aptitude_test_questions : links
    aptitude_questions ||--o{ aptitude_options : has_options
    aptitude_questions ||--o{ aptitude_test_questions : included_in
    users ||--o{ aptitude_attempts : starts
    aptitude_tests ||--o{ aptitude_attempts : attempted_via
    aptitude_attempts ||--o{ aptitude_attempt_answers : records
    aptitude_attempts ||--o| aptitude_results : graded_as

    subjects ||--o{ subject_topics : contains
    subject_topics ||--o{ subject_questions : includes
    learning_courses ||--o{ learning_modules : structured_as
    learning_modules ||--o{ learning_lessons : contains
    learning_lessons ||--o{ learning_resources : attaches
    users ||--o{ lesson_progress : completes

    colleges ||--o{ college_preparation_tracks : offers
    college_preparation_tracks ||--o{ college_preparation_modules : contains
    college_preparation_modules ||--o{ college_questions : tests
    users ||--o{ college_progress : tracks

    dsa_topics ||--o{ dsa_problems : categorizes
    dsa_problems ||--o{ dsa_test_cases : validated_by
    users ||--o{ dsa_submissions : submits
    dsa_problems ||--o{ dsa_submissions : targets
    dsa_submissions ||--o{ dsa_submission_results : produces
    users ||--o{ dsa_user_progress : summarizes
    users ||--o{ dsa_code_snapshots : saves

    system_design_categories ||--o{ system_design_topics : organizes
    system_design_categories ||--o{ system_design_problems : organizes
    users ||--o{ system_design_submissions : submits
    users ||--o{ system_design_progress : completes

    users ||--o{ interviews : schedules
    interviews ||--o{ interview_sessions : runs
    interview_sessions ||--o{ interview_turns : conducts
    interview_sessions ||--o{ interview_messages : logs
    interview_sessions ||--o{ interview_stage_history : transitions
    interview_sessions ||--o{ interview_code_snapshots : captures
    interview_sessions ||--o{ interview_events : emits
    interviews ||--o| interview_reports : produces
    interview_reports ||--o{ interview_evaluations : scores

    users ||--o{ bookmarks : saves
    users ||--o{ user_activity : logs
    users ||--o{ notifications : receives
    users ||--o{ audit_logs : audited_as
```
