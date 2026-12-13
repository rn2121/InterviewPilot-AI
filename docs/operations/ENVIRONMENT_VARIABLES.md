# InterviewPilot AI — Environment Variables Reference

All secrets MUST be supplied via environment variables or a managed secrets store in production. Never commit `.env`, `.env.local`, `.env.production`, or `backend/.env` to Git.

## 1. Backend Core & Database

| Variable | Required (Prod) | Default | Description |
| --- | --- | --- | --- |
| `SPRING_PROFILES_ACTIVE` | Yes | `local` | Set strictly to `prod` in production (`local` for native dev). |
| `SERVER_PORT` | No | `8080` | Spring Boot HTTP listen port. |
| `SPRING_DATASOURCE_URL` | Yes | `jdbc:postgresql://localhost:5432/interviewpilot` | PostgreSQL 16 JDBC URL (or set `DB_HOST`, `DB_PORT`, `DB_NAME`). |
| `SPRING_DATASOURCE_USERNAME` | Yes | `interviewpilot` | PostgreSQL application role username. |
| `SPRING_DATASOURCE_PASSWORD` | Yes | — | Strong PostgreSQL password (never default in prod). |
| `APP_REDIS_ENABLED` | Yes | `true` (`false` in `local`) | Must be `true` in production for distributed rate limiting & caching. |
| `APP_CACHE_TYPE` | Yes | `redis` (in `prod`) | `redis` in production, `simple` allowed locally. |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | Yes | `localhost` / `6379` | Redis 7 connection settings (AUTH password mandatory in prod). |

## 2. Authentication, RBAC, Admin MFA & Rate Limiting

| Variable | Required (Prod) | Default | Description |
| --- | --- | --- | --- |
| `JWT_SECRET` | Yes | — | Cryptographically random 256-bit+ secret (`openssl rand -base64 48`). Prod refuses default value. |
| `JWT_ACCESS_TTL_SECONDS` | No | `900` | Access token TTL (15 minutes). |
| `JWT_REFRESH_TTL_SECONDS` | No | `604800` | Rotating refresh token TTL (7 days). |
| `ADMIN_MFA_ENCRYPTION_KEY` | Yes | Derived from `JWT_SECRET` | **Must be persistent across restarts.** 256-bit base64 key (`openssl rand -base64 32`) encrypting Admin TOTP secrets at rest (AES-256-GCM). |
| `APP_CORS_ALLOWED_ORIGINS` | Yes | `http://localhost:5173,...` | Comma-separated exact HTTPS frontend origins. |
| `APP_REQUIRE_EMAIL_VERIFICATION` | Yes | `true` (in `prod`) | Requires verified email before password login. |
| `APP_RATE_LIMIT_ENABLED` | Yes | `true` | Enables fixed-window API rate limiting. |
| `APP_ADMIN_AUTH_RATE_LIMIT` | No | `15` (`30` in `local`) | Max requests/min/IP on `/api/v1/admin/auth/**`. |
| `GOOGLE_CLIENT_ID` | Optional | Empty | Google Cloud OAuth 2.0 Web Client ID for strict backend `aud`/`azp` OIDC verification. Must match `VITE_GOOGLE_CLIENT_ID`. |

## 3. One-Time First-Admin Bootstrap (Disabled After First Run)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `ADMIN_BOOTSTRAP_ENABLED` | One-time only | `false` | Set `true` ONLY for initial provisioning; remove immediately afterward. Permanently locked by `platform_settings['admin.bootstrap.completed'] = true`. |
| `ADMIN_BOOTSTRAP_EMAIL` | One-time only | Empty | Founder email to create or promote (preserves existing password hash). |
| `ADMIN_BOOTSTRAP_PASSWORD` | New account only | Empty | Min 12 chars when creating a new account (optional when promoting existing account). |
| `ADMIN_BOOTSTRAP_SECRET` | One-time only | Empty | Min 16 chars deployment bootstrap secret. |

## 4. Payments (Razorpay)

| Variable | Required (Prod) | Default | Description |
| --- | --- | --- | --- |
| `PAYMENT_PROVIDER` | Yes | `razorpay` (in `prod`) | Must be `razorpay` in production. |
| `PAYMENT_ALLOW_LOCAL_TEST` | Yes | `false` (in `prod`) | Must be `false` in production so local test confirmation is disabled (`403`). |
| `RAZORPAY_KEY_ID` | Yes | Empty | Razorpay Live Key ID (`rzp_live_...`). |
| `RAZORPAY_KEY_SECRET` | Yes | Empty | Razorpay Live Key Secret (server-side ONLY). |
| `RAZORPAY_WEBHOOK_SECRET` | Yes | Empty | HMAC-SHA256 webhook verification secret configured in Razorpay Dashboard. |

## 5. External Integrations (AI, Code Execution, Email, Storage, Avatar)

| Variable | Required | Description |
| --- | --- | --- |
| `AI_LLM_PROVIDER`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | Optional/Live AI | Configure at least one live provider API key for live AI Mock Interviews & Resume Studio. |
| `CODE_EXEC_PROVIDER`, `JUDGE0_BASE_URL`, `JUDGE0_AUTH_TOKEN` | Recommended | Isolated Judge0 CE execution engine (never run untrusted candidate code inside JVM). |
| `EMAIL_PROVIDER`, `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `APP_FRONTEND_BASE_URL` | Yes (Prod) | Set `EMAIL_PROVIDER=smtp` in production for verification and password-reset emails. |
| `STORAGE_PROVIDER`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Recommended (Prod) | `s3` (AWS S3 / Cloudflare R2 / MinIO) for durable resume & avatar uploads. |
| `TAVUS_API_KEY`, `TAVUS_*_REPLICA_ID`, `TAVUS_*_PERSONA_ID`, `TAVUS_WEBHOOK_SECRET` | Optional | Real-time AI avatar sessions. |

## 6. Frontend Build-Time Variables (`.env.local` / CI Build Args)

> **CRITICAL**: Never place any secret in `VITE_*` variables — Vite bundles them into client-side JavaScript.

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Prod (if separate API origin) | Leave empty when Nginx serves SPA + `/api` on same origin; otherwise set `https://api.<domain>`. |
| `VITE_GOOGLE_CLIENT_ID` | Optional | Public Google OAuth 2.0 Web Client ID (must match backend `GOOGLE_CLIENT_ID`). |
| `VITE_RAZORPAY_KEY_ID` | Prod (Payments) | Public Razorpay Key ID (`rzp_live_...`) for Checkout.js modal. |
| `VITE_ALLOW_DEMO_PAYMENT_SIMULATOR` | No | Must be `false` in production. |
