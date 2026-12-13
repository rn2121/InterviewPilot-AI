# InterviewPilot AI

InterviewPilot AI is a full-stack interview preparation SaaS platform and Founder Control Center built with **React 18 + TypeScript + Vite** (`frontend/`) and **Spring Boot 3 (Java 21) + PostgreSQL 16 + Flyway + Redis 7** (`backend/`).

---

## 1. Product Capabilities

### Customer Portal (`/login`, `/signup`, `/dashboard/**`)
- **Role-Personalized Learning Workspace**: Tailored student and working professional dashboards, progress tracking, bookmarks, and activity history.
- **Aptitude & Core Subjects**: 47 structured aptitude tracks with timed tests, explanations, and core CS subject notes/MCQs (OS, DBMS, CN, OOPs, SQL, Java, Spring Boot).
- **DSA Practice & Compiler**: Curated coding bank with Monaco editor, Judge0 / local execution harness, complexity analysis, and submission history.
- **System Design Studio (LLD & HLD)**: Interactive architecture canvases, Mermaid diagrams, trade-off rubrics, and design evaluations.
- **AI Mock Interviews**: Round-isolated technical, behavioral, DSA, system design, and managerial interview loops with real-time WebSocket/voice/avatar support.
- **Resume Studio**: PDF resume parsing, ATS scoring, JD matching, templates, and resume builder.
- **Weekly Contests & Career Roadmaps**: Timed coding contests, leaderboards, and personalized career milestone roadmaps.
- **Billing & Entitlements**: Server-authoritative Razorpay checkout, webhook-verified subscriptions, coupons, invoices, and refunds.

### Founder & Company Admin Portal (`/portal-select`, `/admin/login`, `/admin/**`)
- **Dual-Portal Access**: Verified `ADMIN` / `SUPER_ADMIN` accounts (with backend `ADMIN_MANAGE` permission) see a role-aware `/portal-select` screen to enter either the **Customer Portal** or **Company / Admin Portal**. Normal customers never see admin navigation and are blocked at both router and backend API layers (`401`/`403`).
- **Admin Security & TOTP MFA**: Dedicated `/api/v1/admin/auth/**` endpoints, AES-256-GCM encrypted TOTP MFA secrets, BCrypt single-use recovery codes, rate limiting, progressive brute-force lockout, audit logging, and a permanent one-time `AdminBootstrapRunner` lock.
- **Founder Control Center**: Real PostgreSQL-backed KPI overview (DAU/WAU/MAU, 15m active window, free vs. paid, conversion rate, gross/net revenue), user growth & product engagement analytics, payment & webhook reconciliation, authorized CSV export, user/role/content/contest/support/coupon management, audit logs, and live System Health (`/admin/system-health`).

---

## 2. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript 5.7, Vite 6, Tailwind CSS, Radix UI, Zustand 5, TanStack Query 5, React Router 6, Monaco Editor, Recharts, Playwright |
| **Backend** | Java 21, Spring Boot 3.3.4, Spring Security 6, JJWT 0.12.6, Spring Data JPA, Flyway (`V1`–`V17`), Micrometer/Actuator, OpenAPI 3 / Swagger UI |
| **Data & Infra** | PostgreSQL 16, Redis 7 (optional local fallback), Nginx (TLS/reverse proxy), Docker Compose, Razorpay Java SDK, AWS S3 SDK v2, Apache PDFBox 3 |

---

## 3. Repository Architecture

```text
InterviewPilot-AI/
├── frontend/                   # React 18 + TypeScript + Vite SPA
│   ├── public/                 # Static public assets (avatars)
│   ├── src/
│   │   ├── components/         # Shared UI primitives, common components, LLD/HLD widgets
│   │   ├── features/           # Feature modules (auth, dashboard, dsa, mock-interview, payments, resume-studio, system-design, assistant)
│   │   ├── pages/              # Route views (customer pages + admin portal pages)
│   │   ├── layouts/            # AppLayout, AdminLayout, AuthLayout, Sidebar, Topbar
│   │   ├── routes/             # AppRouter + UserProtectedRoute / AdminProtectedRoute
│   │   ├── services/           # Typed API clients and domain services
│   │   ├── store/              # Zustand stores (auth, app, payment, interview, assistant, toast)
│   │   ├── hooks/              # Reusable React hooks
│   │   ├── types/              # Shared TypeScript interfaces
│   │   ├── utils/              # Formatting, coupon engine, dual-portal auth redirect helpers
│   │   ├── data/               # Static curriculum & question catalogs
│   │   └── design/             # Design tokens & semantic styling helpers
│   ├── tests/                  # Frontend unit tests (`node --test`)
│   ├── e2e/                    # Playwright Chromium E2E test suites
│   ├── Dockerfile              # Multi-stage Node + Nginx production build
│   ├── .env.example            # Frontend-only `VITE_*` configuration template
│   └── README.md               # Frontend setup & architecture guide
│
├── backend/                    # Java 21 + Spring Boot 3 REST & WebSocket API
│   ├── src/main/java/com/interviewpilot/
│   │   ├── auth/               # Customer & OAuth login, signup, refresh token rotation
│   │   ├── user/               # User profiles, settings, account lifecycle
│   │   ├── security/           # JWT filter, Spring Security, RBAC, TOTP MFA
│   │   ├── admin/              # Founder Control Center, Admin auth, RBAC management, bootstrap, audit logs
│   │   ├── analytics/          # Server-side idempotent platform_events + retention scheduler
│   │   ├── payment/            # Authoritative pricing, Razorpay orders, HMAC webhooks, refunds, coupons
│   │   ├── subscription/       # Subscription lifecycle
│   │   ├── entitlement/        # Access entitlement checks & grants
│   │   ├── aptitude/           # Aptitude tracks, attempts & scoring
│   │   ├── subject/            # Core CS subjects & MCQs
│   │   ├── dsa/                # DSA problem bank & code execution (Judge0 / local)
│   │   ├── lld/ hld/ systemdesign/  # System Design studios & evaluations
│   │   ├── interview/ avatar/  # AI mock interviews, WebSocket orchestration & voice/avatar adapters
│   │   ├── resumestudio/       # PDF extraction, ATS analysis & resume builder
│   │   ├── contest/ roadmap/ learning/  # Contests, roadmaps & learning hub
│   │   ├── notification/ activity/ bookmark/ dashboard/ report/ workspace/ onboarding/
│   │   ├── ai/ assistant/ integration/ config/ common/ exception/
│   │   └── InterviewPilotApplication.java
│   ├── src/main/resources/
│   │   ├── db/migration/       # Forward-only Flyway SQL migrations (V1–V17)
│   │   ├── application.yml
│   │   ├── application-local.yml
│   │   └── application-prod.yml
│   ├── src/test/               # JUnit 5 integration & security test suite
│   ├── Dockerfile              # Multi-stage Maven + Temurin 21 JRE image
│   ├── .env.example            # Backend environment template
│   └── README.md               # Backend setup & architecture guide
│
├── deploy/                     # Production Nginx configs & backup/validation shell scripts
├── docs/
│   ├── architecture/           # System architecture & frontend-to-backend mapping
│   ├── api/                    # REST/WebSocket API & third-party integration guide
│   ├── database/               # Flyway migration & rollback policies
│   ├── development/            # Local macOS native PostgreSQL setup guide
│   └── operations/             # Deployment, environment variables, security checklist, runbook
├── .github/workflows/ci.yml    # GitHub Actions CI (frontend, backend, prod config validation)
├── docker-compose.yml          # Local Docker PostgreSQL + Redis + Backend stack
├── docker-compose.prod.yml     # Hardened production stack
└── .env.production.example     # Production secrets template (placeholders only)
```

---

## 4. Quick Start (Local Development)

### Prerequisites
- **Java 21** (OpenJDK / Temurin) and **Maven 3.9+**
- **Node.js 20+** and **npm 10+**
- **PostgreSQL 16** (native Homebrew/system install or Docker via `docker-compose.yml`)

### Step 1 — Database & Environment Setup
1. Ensure PostgreSQL 16 is running with database `interviewpilot` (see [docs/development/LOCAL_MACOS_SETUP_NO_DOCKER.md](docs/development/LOCAL_MACOS_SETUP_NO_DOCKER.md) or run `docker compose up -d postgres redis`).
2. Copy environment templates (never commit real `.env` files):
   ```bash
   cp backend/.env.example backend/.env
   chmod 600 backend/.env
   cp frontend/.env.example frontend/.env.local
   ```
3. Generate and set persistent local `JWT_SECRET` and `ADMIN_MFA_ENCRYPTION_KEY` in `backend/.env`:
   ```bash
   openssl rand -base64 48   # JWT_SECRET
   openssl rand -base64 32   # ADMIN_MFA_ENCRYPTION_KEY
   ```

### Step 2 — Run Backend (`http://127.0.0.1:8080`)
```bash
mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local
```
Flyway automatically applies migrations `V1`–`V17` on startup.

### Step 3 — Run Frontend (`http://127.0.0.1:5173`)
```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```
Vite automatically proxies `/api` and `/ws` requests to `http://127.0.0.1:8080`.

---

## 5. Running Tests

### Backend (JUnit 5 + Spring Security + RBAC + Payments + MFA + Analytics)
```bash
mvn -B -f backend/pom.xml test -Dtest="!PostgresTestcontainersIT"
```
With Docker available, also run native PostgreSQL 16 Testcontainers verification:
```bash
mvn -B -f backend/pom.xml test -Dtest=PostgresTestcontainersIT
```

### Frontend (Typecheck, Unit Tests, Production Build & Playwright E2E)
```bash
cd frontend
npm run typecheck
npm test
npm run build
# With local backend & frontend running:
PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 npm run test:e2e
```

---

## 6. Documentation Index

| Topic | Document |
|---|---|
| **Frontend Guide** | [frontend/README.md](frontend/README.md) |
| **Backend Guide** | [backend/README.md](backend/README.md) |
| **Architecture & Domain Mapping** | [docs/architecture/BACKEND_ARCHITECTURE_AND_MAPPING.md](docs/architecture/BACKEND_ARCHITECTURE_AND_MAPPING.md) |
| **API & Integrations Reference** | [docs/api/API_AND_INTEGRATIONS_GUIDE.md](docs/api/API_AND_INTEGRATIONS_GUIDE.md) (OpenAPI UI at `/swagger-ui.html`) |
| **Database Migrations (V1–V17)** | [docs/database/DATABASE_MIGRATIONS.md](docs/database/DATABASE_MIGRATIONS.md) |
| **Local macOS Setup (No Docker)** | [docs/development/LOCAL_MACOS_SETUP_NO_DOCKER.md](docs/development/LOCAL_MACOS_SETUP_NO_DOCKER.md) |
| **Production Deployment** | [docs/operations/DEPLOYMENT.md](docs/operations/DEPLOYMENT.md) |
| **Environment Variables** | [docs/operations/ENVIRONMENT_VARIABLES.md](docs/operations/ENVIRONMENT_VARIABLES.md) |
| **Security Checklist** | [docs/operations/SECURITY_CHECKLIST.md](docs/operations/SECURITY_CHECKLIST.md) |
| **Production Runbook** | [docs/operations/PRODUCTION_RUNBOOK.md](docs/operations/PRODUCTION_RUNBOOK.md) |

---

## 7. Security, Auth & Billing Highlights

- **Authentication**: BCrypt-12 passwords, short-lived JWT access tokens (`15m`), rotating SHA-256 hashed refresh tokens with replay detection, Google OIDC ID-token verification (optional when `GOOGLE_CLIENT_ID` is configured).
- **Authorization**: Server-side DB-backed RBAC (`USER`, `ADMIN`, `SUPER_ADMIN`, `CONTENT_MANAGER`, `SUPPORT`) enforced on every `/api/v1/admin/**` controller via `@PreAuthorize`.
- **Admin Provisioning**: One-time environment-driven `AdminBootstrapRunner` permanently locks via `platform_settings['admin.bootstrap.completed'] = true`. Public signup never grants admin privileges.
- **Payments**: Prices resolved strictly server-side; Razorpay checkout signatures and webhooks verified via HMAC-SHA256 with idempotent `payment_events` tracking before granting entitlements.
