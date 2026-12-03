# InterviewPilot AI — Full-Stack Interview Preparation SaaS

InterviewPilot AI is a full-stack AI-powered technical interview preparation platform built with **React 18 + TypeScript + Vite** on the frontend and **Spring Boot 3 (Java 21) + PostgreSQL 16 + Flyway + Redis 7** on the backend.

## Core Modules

- **Authentication & Account Security**: Email/password signup & login with BCrypt, short-lived JWT access tokens + rotating SHA-256 refresh tokens with reuse detection, hardened Google OIDC ID-token verification (`iss`, `exp`, `aud`, `azp`, `email_verified`), password change (revokes active sessions), active session listing & revocation, and avatar upload (Local or AWS S3 / Cloudflare R2 / MinIO).
- **Aptitude Engine**: Database-backed categories (Quantitative, Logical Reasoning, Verbal Ability, Analytical Puzzles, Data Interpretation), topic drills & mock tests, server-authoritative timers, answer auto-save, server-side grading, review explanations, and analytics.
- **DSA Practice Workspace**: Database-backed problem catalog (12 seeded problems `dsa-1`..`dsa-12` + admin bulk import), Monaco code editor, isolated Judge0 execution with multi-language driver harnesses (Java, C++, Python, JavaScript, TypeScript), hidden test case protection, code snapshots, and submission history.
- **Core Subjects, Learning Hub & College Prep**: Database-backed 9 Core CS subjects (including COA & Software Engineering), 8 Learning Hub tracks, College & Company Prep curriculum with unit completion persistence, bookmarks, activity timeline, and notifications.
- **System Design (LLD & HLD)**: Database-backed LLD/HLD topics and problems with structured design submission persistence and an honest deterministic structural rubric checklist (`DETERMINISTIC_STRUCTURAL_CHECKLIST`).
- **AI Mock Interviews, Voice & Avatar**: Normal and DSA AI Mock Interviews persisted in PostgreSQL with REST + STOMP WebSocket turn streaming, idempotent turn submission, code events, structured reports, configurable OpenAI/Gemini LLM + OpenAI Whisper/TTS backend voice endpoints (with transparent browser Web Speech API fallback), and Tavus CVI WebRTC avatar session management bound strictly to owned persisted interview UUIDs.
- **Payments & Subscriptions**: Razorpay Checkout.js + server-side HMAC-SHA256 verification, idempotent webhooks (`payment.captured`, `refund.processed`, `subscription.charged`, `subscription.halted`, `subscription.cancelled`), coupons, invoices, Monthly & Annual Pro plans, subscription history, and scheduled expiry enforcement.
- **Admin Operations Console (`/admin`)**: RBAC-protected (`ADMIN`, `CONTENT_MANAGER`) dashboard for user status/role management, real transactional JSON/CSV bulk content import with per-row error reporting and duplicate skipping, payments/subscriptions overview, and audit logs.
- **Redis Rate Limiting & Caching**: Atomic Redis `INCR` + `EXPIRE(65s)` fixed-window rate limiting with graceful fail-open fallback, plus scoped `@Cacheable` / `@CacheEvict` Redis caching with per-cache TTLs and fail-open `CacheErrorHandler`.

---

## Quick Local Setup

### Prerequisites
- **Node.js 20+** and **npm 10+**
- **Java 21** (OpenJDK 21) and **Maven 3.9+**
- **PostgreSQL 16** and **Redis 7** (optional for `local-h2` quickstart; required for full production-parity mode)

### 1. Environment Templates
- Frontend: copy `.env.example` to `.env.local` (default `VITE_API_BASE_URL=http://localhost:8080`).
- Backend: copy `backend/.env.example` to `backend/.env` and set secrets/credentials as needed.
- **Never commit `.env`, `.env.local`, or `.env.production` to Git.**

### 2. Run Backend Locally

**Option A — Zero-dependency local quickstart (H2 in PostgreSQL compatibility mode, Flyway V1–V4):**
```bash
mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local-h2
```
Or from the packaged JAR:
```bash
mvn -f backend/pom.xml package -DskipTests
java -jar backend/target/interviewpilot-backend-1.0.0.jar --spring.profiles.active=local-h2
```

**Option B — Full PostgreSQL 16 + Redis 7 local mode:**
```bash
export SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/interviewpilot
export SPRING_DATASOURCE_USERNAME=interviewpilot
export SPRING_DATASOURCE_PASSWORD=your_local_password
export REDIS_HOST=localhost
export REDIS_PORT=6379
export APP_CACHE_TYPE=redis
mvn -f backend/pom.xml spring-boot:run
```

Backend Swagger / OpenAPI UI is served at `http://localhost:8080/swagger-ui.html` and health check at `http://localhost:8080/actuator/health`.

### 3. Run Frontend Locally
```bash
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Database Migrations (Flyway)

Migrations live in `backend/src/main/resources/db/migration/` and run automatically on startup with `spring.jpa.hibernate.ddl-auto=validate`:
- `V1__identity_and_billing_schema.sql`: Users, RBAC roles, sessions, refresh tokens, payments, webhooks, refunds, subscriptions, coupons, audit logs.
- `V2__learning_assessment_and_interview_schema.sql`: Aptitude, Core Subjects, Learning Hub, College Prep, DSA, System Design, AI Mock Interviews, Avatar sessions, bookmarks, activity, notifications.
- `V3__seed_roles_plans_coupons_and_catalog.sql`: Baseline RBAC roles, plans, coupons, and initial catalog records.
- `V4__seed_complete_catalog_and_schema_extensions.sql`: Schema extensions (`content_import_jobs` skip/fail/error columns, `subscriptions.gateway_subscription_id`, `system_design_submissions.evaluation_rubric_json`, performance indexes), Annual Pro plan (`plan-pro-annual`), and complete catalog expansion across all 6 learning modules.

---

## Testing Guide

### Backend Automated Suite (22 JUnit tests covering P0, P1, P2, Security, OAuth, Webhooks, Bulk Import, Voice, Redis)
```bash
mvn -B -f backend/pom.xml test
```

### Native PostgreSQL 16 Testcontainers Integration Test (requires running Docker Engine)
```bash
# On macOS with Docker Desktop:
DOCKER_HOST=unix://$HOME/.docker/run/docker.sock mvn -B -f backend/pom.xml test -Dtest=PostgresTestcontainersIT
```

### Frontend Typecheck & Production Build
```bash
npm run typecheck
npm run build
```

---

## Documentation Index
- [Architecture & Domain Mapping](docs/BACKEND_ARCHITECTURE_AND_MAPPING.md)
- [API Reference & Third-Party Integrations](docs/API_AND_INTEGRATIONS_GUIDE.md)
- [DevOps Handover Notes](docs/DEVOPS_HANDOVER_NOTES.md)
- [Deployment & Rollback Reference](docs/PRODUCTION_DEPLOYMENT_AND_ROLLBACK_GUIDE.md)
