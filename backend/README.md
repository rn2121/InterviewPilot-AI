# InterviewPilot AI — Backend (`backend/`)

Java 21 + Spring Boot 3.3.4 REST & WebSocket backend backed by PostgreSQL 16, Flyway (`V1`–`V17`), Spring Security 6, JWT, RBAC, TOTP MFA, Razorpay payments, and server-side analytics event tracking.

## Package Architecture

Modular package-by-feature layout under `src/main/java/com/interviewpilot/`:

- **Identity & Access**: `auth/`, `user/`, `security/`, `onboarding/`
- **Founder & Admin Control Center**: `admin/`, `analytics/`
- **Billing & Entitlements**: `payment/`, `subscription/`, `entitlement/`
- **Learning & Interview Domains**: `aptitude/`, `subject/`, `dsa/`, `lld/`, `hld/`, `systemdesign/`, `interview/`, `avatar/`, `resumestudio/`, `contest/`, `roadmap/`, `learning/`
- **Workspace & Platform Infrastructure**: `dashboard/`, `activity/`, `bookmark/`, `notification/`, `report/`, `workspace/`, `ai/`, `assistant/`, `integration/`, `config/`, `common/`, `exception/`

## Configuration & Profiles

- `application.yml` — Base configuration (imports optional gitignored `backend/.env`)
- `application-local.yml` — Native PostgreSQL 16 local development (`SPRING_PROFILES_ACTIVE=local`) with graceful in-memory cache/rate-limit fallback when Redis is absent
- `application-prod.yml` — Hardened production profile (`SPRING_PROFILES_ACTIVE=prod`): Redis required, email verification enforced, strict rate limits, actuator details hidden, `PAYMENT_ALLOW_LOCAL_TEST=false`

## Running Locally

```bash
cp backend/.env.example backend/.env
chmod 600 backend/.env
# Set JWT_SECRET and persistent ADMIN_MFA_ENCRYPTION_KEY in backend/.env

mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local
```

- Health check: `http://127.0.0.1:8080/actuator/health`
- Swagger / OpenAPI UI (local profile): `http://127.0.0.1:8080/swagger-ui.html`

## Database Migrations

Flyway runs forward-only SQL migrations from `src/main/resources/db/migration/` (`V1` through `V17`) with Hibernate `ddl-auto=validate`. Never edit or delete applied migrations — see [docs/database/DATABASE_MIGRATIONS.md](../docs/database/DATABASE_MIGRATIONS.md).

## Running Tests

```bash
# Full JUnit 5 suite (66 tests: RBAC, MFA, Founder analytics, payments, Google OIDC, DSA, LLD/HLD, Resume Studio, Interviews)
mvn -B -f backend/pom.xml test -Dtest="!PostgresTestcontainersIT"

# Native PostgreSQL 16 Testcontainers verification (requires Docker)
mvn -B -f backend/pom.xml test -Dtest=PostgresTestcontainersIT
```
