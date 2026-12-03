# InterviewPilot AI — DevOps Handover Notes

> Scope note: Product development is complete and verified locally. Cloud deployment, domains, TLS certificates, CI/CD pipelines, and managed infrastructure provisioning are handed over to DevOps.

## 1. Ready-to-Deploy Assets Included in Repository
- `Dockerfile.frontend` — Multi-stage Node 20 build + Nginx SPA server.
- `backend/Dockerfile` — Multi-stage Maven / Java 21 runtime container.
- `docker-compose.yml` & `docker-compose.prod.yml` — PostgreSQL 16, Redis 7 (AUTH-protected), Spring Boot backend, Nginx frontend proxy.
- `deploy/nginx/default.conf` — Reverse proxy, WebSocket upgrade for `/ws/interviews`, security headers.
- `deploy/scripts/` — Config validator, PostgreSQL backup/restore scripts.
- `.env.example`, `.env.production.example`, `backend/.env.example` — Complete environment templates (zero real secrets committed).

## 2. Database & Cache Requirements
- **PostgreSQL 16**: Flyway runs migrations `V1` through `V4` automatically on startup; Hibernate runs `ddl-auto=validate`.
- **Redis 7**: Set `APP_CACHE_TYPE=redis`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` in staging/prod. Used actively by:
  - `RateLimitFilter` (atomic fixed-window `INCR` + `EXPIRE(65s)`, key prefix `interviewpilot:ratelimit:`)
  - `RedisCacheConfig` (JSON-serialized catalog caches with 5m/10m TTLs, key prefix `interviewpilot:cache:`, `@CacheEvict` on admin content mutations)
- **Scheduled Jobs**: `@EnableScheduling` runs `SubscriptionService.expireEndedSubscriptions()` hourly (safe to run across instances due to idempotent status updates; for multi-replica scale, optionally add ShedLock in a future infra milestone).

## 3. Webhook Endpoints to Register with Vendors
1. **Razorpay**: `POST https://<your-domain>/api/v1/payments/webhooks/razorpay`
   - Events: `payment.captured`, `payment.failed`, `refund.processed`, `refund.created`, `payment.refunded`, `subscription.charged`, `subscription.activated`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `invoice.payment_failed`.
   - Secret header: `X-Razorpay-Signature` verified via HMAC-SHA256 using `RAZORPAY_WEBHOOK_SECRET`.
2. **Tavus CVI**: `POST https://<your-domain>/api/v1/interviews/{interviewId}/avatar/events`
   - Secret header: `X-Tavus-Signature` verified using `TAVUS_WEBHOOK_SECRET`.

## 4. Secrets & External Credentials Needed for Live Vendor Verification
- `JWT_SECRET` (256-bit+ cryptographically random string)
- `POSTGRES_PASSWORD`, `REDIS_PASSWORD`
- `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `JUDGE0_BASE_URL` + `JUDGE0_AUTH_TOKEN` (or RapidAPI key/host)
- `OPENAI_API_KEY` and/or `GEMINI_API_KEY` + `VOICE_API_KEY`
- `TAVUS_API_KEY`, replica/persona IDs, `TAVUS_WEBHOOK_SECRET`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`
- `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (+ optional `S3_ENDPOINT` for R2/MinIO)

## 5. Known Limitations & Post-Handover Verification Items
- Live vendor sandbox tests (Razorpay live test mode, live Judge0 execution, live OpenAI/Gemini LLM & Whisper/TTS, live Tavus room creation, live SMTP delivery, live S3 bucket upload, live Google OAuth login) are `BLOCKED BY EXTERNAL CREDENTIALS` until DevOps injects test/staging keys.
- `PostgresTestcontainersIT` (updated to assert `V1`–`V4` migrations and catalog counts on PostgreSQL 16) should be executed in CI or locally with Docker Engine running (`DOCKER_HOST=unix://$HOME/.docker/run/docker.sock mvn -f backend/pom.xml test -Dtest=PostgresTestcontainersIT`).
