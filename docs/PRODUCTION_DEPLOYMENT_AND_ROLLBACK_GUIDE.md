# InterviewPilot AI — Final Staging Execution, Production Readiness Audit & Rollback Guide

**Audit Timestamp:** 2026-12-03  
**Docker Environment:** Docker Engine `29.10.1` · Docker Compose `v5.8.1`  
**Production Release Recommendation:** **`NO-GO` FOR PRODUCTION**  
**Why `NO-GO`:** Core container infrastructure (Docker builds, Docker Compose validation, native PostgreSQL 16.16 Flyway + Hibernate + restart persistence, Redis 7 AUTH, Spring Boot `prod` health, Nginx 1.27 proxy/headers, and non-destructive isolated backup/restore) has now **PASSED LIVE on Docker**. However, **4 release-blocking staging gates remain `BLOCKED`**: (1) `.env.production` still contains `<PLACEHOLDER>` values for 6 required secrets + external providers, (2) Playwright real browser E2E has not yet been executed, (3) direct TLS certificate verification requires staging domain certs, and (4) live external provider sandboxes (Razorpay, Judge0, LLM, Tavus, Google OAuth, SMTP, S3) await real credentials.

---

## 1. Evidence-Based Staging Readiness Matrix (`PASS` / `FAIL` / `BLOCKED`)

| # | Check | Status | Scope | Exact Command Executed | Actual Output / Evidence | Remaining Blocker / Remediation |
|---|---|---|---|---|---|---|
| 1 | **Docker Engine & Compose Availability** | **PASS** | Live Docker Host | `docker version --format '{{.Server.Version}}' && docker compose version` | `29.10.1` · `Docker Compose version v5.8.1` | None. |
| 2 | **`.env.production` Presence, Permissions & Secrets Audit** | **BLOCKED** | Host Config Audit | Python env audit (secret values never printed) | `.env.production` EXISTS (`chmod 0600`), `APP_CORS_ALLOWED_ORIGINS`, `POSTGRES_DB`, `POSTGRES_USER` = `SET`; **6 required secrets still `PLACEHOLDER`**: `JWT_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (plus optional vendor keys). | Replace placeholders with real generated secrets (`openssl rand`) and sandbox vendor credentials before launching `docker-compose.prod.yml`. |
| 3 | **Live Docker Compose Production Validation** | **PASS** | Live Docker Compose | `docker compose -f docker-compose.prod.yml --env-file .env.production config --quiet` | Exit code `0` (valid YAML, interpolation, internal-only DB/Redis, healthchecks). | None. |
| 4 | **Static Config & Script Security Validator** | **PASS** | Static | `./deploy/scripts/validate_prod_config.sh` | `PASS` on `sh -n` (all 5 scripts), 100% of `application.yml` env vars mapped, Postgres/Redis internal-only (no public ports), Redis `--requirepass` + `REDISCLI_AUTH`, all 4 core healthchecks verified. | None. |
| 5 | **Production Docker Image Builds (Backend & Frontend)** | **PASS** | Live Docker Build | `docker build -t interviewpilot-backend:staging-verify ./backend` & `docker build -t interviewpilot-frontend:staging-verify -f Dockerfile.frontend .` | Both built `19/19` steps (`101.1s` backend, `103.4s` frontend). Added `.dockerignore` to shrink frontend context from `363 MB` to `~3 MB`. | None. |
| 6 | **Native PostgreSQL 16 Testcontainers IT** | **PASS** | Live Docker (`postgres:16-alpine`) | `mvn -B -o -f backend/pom.xml test -Dtest=PostgresTestcontainersIT` *(with `api.version=1.44` for Docker 29)* | `Database: PostgreSQL 16.16` -> `Successfully applied 3 migrations to schema "public", now at version v3 (0.168s)` -> Hibernate `ddl-auto: validate` passed -> `Tests run: 1, Failures: 0, Errors: 0, Skipped: 0`. | None. |
| 7 | **Live PostgreSQL 16 Flyway & Container Restart Persistence** | **PASS** | Live Ephemeral Docker Stack | `psql` query on `flyway_schema_history` + `INSERT` + `docker restart` + `SELECT` | `flyway_schema_history`: versions `1`, `2`, `3` all `success = t`; `staging_restart_probe` returned `persisted_ok` after `docker restart`. | None. |
| 8 | **Live Redis 7 AUTH Enforcement & Spring Cache** | **PASS** | Live Ephemeral Docker Stack | `redis-cli ping` (no auth) & `REDISCLI_AUTH=... redis-cli ping` + Spring Boot `APP_CACHE_TYPE=redis` | Unauthenticated ping -> `NOAUTH Authentication required.`; authenticated ping -> `PONG`; Spring Boot `prod` `/actuator/health` -> `{"status":"UP"}`. | None. |
| 9 | **Live Nginx 1.27 Config, `/healthz`, `/api` Proxy & Security Headers** | **PASS** | Live Ephemeral Docker Stack | `nginx -t` + `wget /healthz`, `/api/health`, `/` headers | `nginx.conf test is successful`; `/healthz` -> `ok`; `/api/health` -> `{"tavusConfigured":false,"status":"ok","provider":"tavus_cvi_webrtc"}`; live headers confirmed: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`. | None (HTTP/LB mode verified; direct TLS cert check is item #14). |
| 10 | **Live Non-Destructive Backup, SHA-256 & Isolated DB Restore** | **PASS** | Live Ephemeral Docker Stack | `backup_postgres.sh` + `verify_backup_restore.sh` against live PG 16 | Created `/backups/interviewpilot_20261202T200526Z.dump`, SHA-256 `OK`, restored into isolated `interviewpilot_restore_verify_20261202200526` (`flyway_schema_history: 3`, `roles: 4`, `subscription_plans: 4`, `coupons: 7`, `aptitude_tests: 3`, `dsa_problems: 3`), cleaned up temp DB only. | None. |
| 11 | **Backend Security/E2E Suite & Browser Bundle Secret Scan** | **PASS** | Local Automated & Artifact Scan | `mvn -B -o -f backend/pom.xml test` + `grep` on `dist/` | `Tests run: 7, Failures: 0, Errors: 0, Skipped: 0`; `PASS: ZERO BACKEND SECRETS IN dist/ BROWSER BUNDLE`; `5/5` voice scenarios green. | None. |
| 12 | **Persistent `docker-compose.prod.yml` Staging Boot (`stage_deploy_and_verify.sh`)** | **BLOCKED** | Staging Infrastructure | Deferred safely because `.env.production` has 6 `<PLACEHOLDER>` secrets | Refused to initialize `pgdata_prod` volume with literal `<GENERATE_...>` placeholder passwords. | Populate real secrets in `.env.production`, then run `./deploy/scripts/stage_deploy_and_verify.sh .env.production`. |
| 13 | **Real Browser Playwright 10-Journey E2E** | **BLOCKED** | Staging Infrastructure | `PLAYWRIGHT_BASE_URL=... npm run test:e2e` | `@playwright/test` and Chromium not yet installed; spec ready at `e2e/full-saas-journeys.spec.ts`. | Run `npm install -D @playwright/test && npx playwright install chromium` then `npm run test:e2e`. |
| 14 | **Direct Nginx TLS Certificate Loading & HTTPS 301 Redirect** | **BLOCKED** | Staging Infrastructure | `deploy/nginx/default-tls.conf` | Validated statically; no staging domain certificates mounted in `deploy/certs/`. | Mount valid `fullchain.pem`/`privkey.pem` in `deploy/certs/` and verify via `curl -sI` + `openssl s_client`. |
| 15 | **External Providers (Razorpay, Judge0, OpenAI/Gemini, Tavus, Google OAuth, SMTP, S3)** | **BLOCKED** | External Sandbox / Live | — | All vendor keys in `.env.production` are still `<PLACEHOLDER>` or `EMPTY`. | Add real sandbox keys to `.env.production` and run live sandbox smoke tests. |

---

## 2. Exact Commands to Unblock Remaining Staging Gates

### Step 1: Populate Real Staging Secrets in `.env.production` (Keep `chmod 600`, Never Commit)
```bash
# Generate cryptographically random local staging secrets:
openssl rand -base64 48   # -> JWT_SECRET
openssl rand -base64 32   # -> POSTGRES_PASSWORD
openssl rand -base64 32   # -> REDIS_PASSWORD
```
Also replace `<PLACEHOLDER>` values in `.env.production` with:
- Real Razorpay **Test Mode** keys (`rzp_test_*` for `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`)
- Real staging sandbox credentials for any enabled external providers (`JUDGE0_*`, `OPENAI_API_KEY` or `GEMINI_API_KEY`, `TAVUS_*`, `GOOGLE_CLIENT_ID`, `SMTP_*`, `S3_*`) — or leave unused optional provider values blank (`=`) rather than `<PLACEHOLDER>` strings!

### Step 2: Install Playwright Chromium & Run Full Staging Stack + 10-Journey Browser E2E
```bash
npm install -D @playwright/test
npx playwright install chromium
./deploy/scripts/stage_deploy_and_verify.sh .env.production
```

### Step 3: Verify Direct TLS (When Terminating TLS on Nginx Instead of a Cloud Load Balancer)
```bash
# Place fullchain.pem and privkey.pem in deploy/certs/ (chmod 600) and mount deploy/nginx/default-tls.conf
curl -sI http://staging.interviewpilot.ai | grep -iE "^HTTP/|^location:"
curl -sI https://staging.interviewpilot.ai | grep -iE "^HTTP/|strict-transport-security|x-frame-options|x-content-type-options"
openssl s_client -connect staging.interviewpilot.ai:443 -servername staging.interviewpilot.ai </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates
```

---

## 3. Rollback Runbook

### Application Rollback (Zero-Data-Loss Release Revert)
```bash
# Tag known-good images prior to every release:
docker tag interviewpilot-prod-backend:latest interviewpilot-prod-backend:v$(date +%Y%m%d%H%M)
docker tag interviewpilot-prod-frontend:latest interviewpilot-prod-frontend:v$(date +%Y%m%d%H%M)

# Revert without touching volumes:
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --no-build backend frontend
```

### Database Rollback (Only if a Faulty Migration Corrupted Data)
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production stop backend
docker exec interviewpilot-prod-pg-backup /usr/local/bin/backup_postgres.sh
docker exec -i interviewpilot-prod-pg-backup \
  /bin/sh /usr/local/bin/restore_postgres.sh /backups/interviewpilot_<TIMESTAMP>.dump
docker compose -f docker-compose.prod.yml --env-file .env.production start backend
```
