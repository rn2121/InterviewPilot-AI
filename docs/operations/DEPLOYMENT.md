# InterviewPilot AI — Production Deployment Guide

## 1. Architecture Overview

- **Frontend**: React 18 + TypeScript + Vite SPA built into static assets served behind Nginx (`frontend/Dockerfile`, `deploy/nginx/default-tls.conf`, `deploy/nginx/shared_locations.inc`).
- **Backend**: Java 21 + Spring Boot 3.3.4 (`backend/Dockerfile`, `SPRING_PROFILES_ACTIVE=prod`).
- **Database**: PostgreSQL 16 (internal private network only — never expose port `5432` publicly), managed via forward-only Flyway migrations `V1`–`V17` with `spring.jpa.hibernate.ddl-auto=validate`.
- **Cache & Distributed Rate Limiting**: Redis 7 with password authentication (internal private network only — never expose port `6379` publicly).
- **Reverse Proxy & TLS**: Nginx terminates HTTPS/TLS (`deploy/nginx/default-tls.conf`), proxies `/api/**` and `/ws/**` to `backend:8080`, applies static asset caching headers for immutable Vite `/assets/**` bundles, and sets security headers.

---

## 2. Pre-Deployment Build Verification

### Frontend Production Build
```bash
cd frontend
npm ci
npm run typecheck
npm test
npm run build
```
Artifacts are emitted to `frontend/dist/`.

### Backend Production Build & Automated Verification
```bash
mvn -B -f backend/pom.xml clean package -Dtest="!PostgresTestcontainersIT"
```
Produces the executable JAR in `backend/target/interviewpilot-backend-1.0.0.jar`.

---

## 3. Secrets & Environment Injection

- **Never** deploy using local `.env` files committed to Git.
- Inject all secrets via your deployment platform's secrets manager (AWS Secrets Manager, GCP Secret Manager, Vault, Kubernetes Secrets, or host-only `chmod 600` `.env.production` outside the Git repo).
- See `ENVIRONMENT_VARIABLES.md` for every mandatory production variable (including `JWT_SECRET`, `ADMIN_MFA_ENCRYPTION_KEY`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).
- Run pre-flight config validation before starting containers:
  ```bash
  ./deploy/scripts/validate_prod_config.sh .env.production
  ```

---

## 4. Production Stack Startup (Docker Compose / Container Orchestrator)

```bash
# 1. Verify TLS certificates exist at deploy/certs/fullchain.pem & privkey.pem (or cloud LB terminates TLS)
# 2. Take a fresh pre-deploy PostgreSQL backup (for upgrades)
./deploy/scripts/backup_postgres.sh

# 3. Build and start stack with hardened prod profile
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# 4. Verify backend health & Flyway V17 schema validation
docker compose -f docker-compose.prod.yml logs --tail=80 backend
curl -fsS https://<your-domain>/actuator/health
```

---

## 5. Production Configuration Hardening Summary

- **`application-prod.yml`**:
  - `spring.jpa.hibernate.ddl-auto: validate`
  - `management.endpoint.health.show-details: never` (never exposes internal DB/disk details publicly)
  - `app.redis.enabled: true`, `spring.cache.type: redis`
  - `app.auth.require-email-verification: true`
  - `app.rate-limit.enabled: true` (`auth`: 25/min, `admin-auth`: 15/min)
  - `app.payment.provider: razorpay`, `app.payment.allow-local-test: false`
- **Connection Pooling (HikariCP)**: Configured in `application.yml` (`maximum-pool-size: 20`, `minimum-idle: 5`, `connection-timeout: 30000`). Size according to PostgreSQL `max_connections` and replica count.
- **API Timeouts**: Frontend `apiClient.ts` enforces 25s client request timeout; AI/Voice/Google clients enforce bounded HTTP timeouts (`8s`–`45s`).
- **CORS**: Strictly restrict `APP_CORS_ALLOWED_ORIGINS` to your exact HTTPS production origin(s).

---

## 6. First-Time Founder/Admin Provisioning in Production

1. On initial deployment ONLY, inject:
   - `ADMIN_BOOTSTRAP_ENABLED=true`
   - `ADMIN_BOOTSTRAP_EMAIL=<founder-email>`
   - `ADMIN_BOOTSTRAP_PASSWORD=<strong-password-min-12-chars>` (required for new account; preserved if existing)
   - `ADMIN_BOOTSTRAP_SECRET=<random-secret-min-16-chars>`
2. Confirm startup log prints `[AdminBootstrap] First administrator ... permanently closed.`
3. Immediately remove/unset all `ADMIN_BOOTSTRAP_*` variables from the secrets manager and keep `ADMIN_BOOTSTRAP_ENABLED=false`.
4. Sign in via `https://<your-domain>/admin/login`, enroll TOTP MFA in `/admin/settings`, store recovery codes offline, and enable `auth.admin_mfa_required = true`.

---

## 7. Deployment Rollback Plan

1. **Application Rollback (No Destructive DB Drop)**:
   - Re-deploy the previous immutable Docker image tag (`backend` / `frontend`).
   - Forward-only Flyway migrations (`V15`–`V17`) are additive (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) so prior app versions can be rolled back safely without dropping newly created tables.
2. **Database Point-in-Time Restore (Last Resort)**:
   - Only if data corruption occurred: stop backend writes, restore the pre-deploy dump using `./deploy/scripts/restore_postgres.sh <backup-file>.dump`, verify SHA-256 checksum, and restart the previous application tag.
