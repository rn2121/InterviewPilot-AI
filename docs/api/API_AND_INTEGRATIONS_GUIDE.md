# InterviewPilot AI — API Reference & Third-Party Integrations Guide

## 1. Key REST & WebSocket Endpoints

Interactive OpenAPI 3 documentation is available at `/swagger-ui.html` and `/v3/api-docs` when the backend is running.

### Authentication & Account (`/api/v1/auth`, `/api/v1/users`)
- `POST /api/v1/auth/signup`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`
- `POST /api/v1/auth/google` — Hardened Google OIDC `idToken` verification (rejects arbitrary `accessToken`-only payloads with `401`)
- `POST /api/v1/auth/verify-email`, `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`
- `GET /api/v1/users/me`, `PUT /api/v1/users/me`, `PUT /api/v1/users/me/onboarding`
- `POST /api/v1/users/me/avatar` — Multipart image upload (PNG/JPEG/WebP, magic-byte validated, <= 5 MB)
- `PUT /api/v1/users/me/password` — Validates current password, updates BCrypt hash, revokes all active sessions & refresh tokens
- `GET /api/v1/users/me/sessions`, `DELETE /api/v1/users/me/sessions/{id}`, `DELETE /api/v1/users/me/sessions/others`

### Learning & Practice Modules
- **Aptitude**: `GET /api/v1/aptitude/categories|topics|tests`, `POST /api/v1/aptitude/tests/{id}/attempts`, `PUT /api/v1/aptitude/attempts/{id}/answers`, `POST /api/v1/aptitude/attempts/{id}/submit`, `GET /api/v1/aptitude/attempts/{id}`
- **DSA**: `GET /api/v1/dsa/topics|problems`, `GET /api/v1/dsa/problems/{id}`, `POST /api/v1/dsa/problems/{id}/run|submit`, `GET|POST /api/v1/dsa/problems/{id}/snapshots`, `GET /api/v1/dsa/submissions`
- **Core Subjects**: `GET /api/v1/subjects`, `GET /api/v1/subjects/{id}`, `POST /api/v1/subjects/topics/{id}/progress`
- **Learning Hub**: `GET /api/v1/learning/courses`, `POST /api/v1/learning/lessons/{id}/progress`
- **College Prep**: `GET /api/v1/college/degrees`, `POST /api/v1/college/units/{id}/progress`
- **System Design**: `GET /api/v1/system-design/topics|problems`, `GET|POST /api/v1/system-design/problems/{id}/submissions` (persists design notes, diagram JSON, and deterministic structural rubric checklist)

### AI Mock Interviews, Voice & Avatar
- `POST /api/v1/interviews`, `GET /api/v1/interviews`, `POST /api/v1/interviews/{id}/turns`, `POST /api/v1/interviews/{id}/code-events`, `POST /api/v1/interviews/{id}/complete`
- WebSocket (STOMP over SockJS): `/ws/interviews` (`/app/interviews/{id}/turn`, `/topic/interviews/{id}`)
- **Backend AI Voice**: `GET /api/v1/voice/status`, `POST /api/v1/voice/transcribe` (multipart audio <= 10 MB), `POST /api/v1/voice/synthesize` (text <= 2000 chars -> `audio/mpeg`)
- **Tavus Avatar**: `POST /api/v1/interviews/{uuid}/avatar/session`, `GET|DELETE /api/v1/interviews/{uuid}/avatar/session/{sessionId}`, `POST /api/v1/interviews/{uuid}/avatar/events` (HMAC webhook)

### Payments, Subscriptions & Admin
- `POST /api/v1/payments/orders`, `POST /api/v1/payments/verify`, `POST /api/v1/payments/webhooks/razorpay`, `POST /api/v1/payments/{id}/refund`, `GET /api/v1/payments/history`
- `GET /api/v1/subscriptions/plans`, `GET /api/v1/subscriptions/current`, `GET /api/v1/subscriptions/history`, `POST /api/v1/subscriptions/cancel`, `POST /api/v1/subscriptions/change-plan`
- **Admin (RBAC `ADMIN` / `CONTENT_MANAGER`)**: `GET /api/v1/admin/analytics/overview`, `GET /api/v1/admin/users`, `PATCH /api/v1/admin/users/{id}/status`, `PUT /api/v1/admin/users/{id}/roles`, `POST /api/v1/admin/content/import`, `POST /api/v1/admin/content/import/file`, `GET /api/v1/admin/content/imports`, `GET /api/v1/admin/payments|subscriptions|audit-logs`

---

## 2. Third-Party Provider Integration & Honest Fallback Policy

| Integration | Env Vars Required | Behavior When Unconfigured |
| --- | --- | --- |
| **Transactional Email (SMTP)** | `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` | Runs in `LOCAL_LOG_ONLY` mode (logs redacted metadata; never claims external delivery). |
| **Object Storage (AWS S3 / R2 / MinIO)** | `STORAGE_PROVIDER=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (+ optional `S3_ENDPOINT`) | Uses local disk storage (`STORAGE_LOCAL_DIR`). In `s3` mode, failures return loud `503`. |
| **Razorpay Payments & Recurring Webhooks** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Returns explicit `503` when live order creation is invoked without credentials. Frontend callbacks never unlock entitlements without server verification. |
| **Judge0 Code Execution** | `JUDGE0_BASE_URL`, `JUDGE0_AUTH_TOKEN` (or `JUDGE0_RAPIDAPI_KEY` + `JUDGE0_RAPIDAPI_HOST`) | Returns honest `503` execution unavailable error. Candidate code is NEVER executed inside the JVM and Accepted verdicts are never fabricated. |
| **LLM (OpenAI / Gemini)** | `AI_LLM_PROVIDER=openai\|gemini`, `OPENAI_API_KEY` or `GEMINI_API_KEY` | Uses deterministic structured interviewer engine (`AI_LLM_PROVIDER=deterministic`) for local development and tests. |
| **Backend AI Voice (Whisper STT / TTS)** | `VOICE_API_KEY` (or `OPENAI_API_KEY`) | `GET /api/v1/voice/status` reports `fallbackMode: browser_web_speech_fallback`; `/transcribe` and `/synthesize` return `503`. |
| **Tavus CVI Avatar** | `TAVUS_API_KEY`, `TAVUS_FEMALE_REPLICA_ID`, `TAVUS_FEMALE_PERSONA_ID`, `TAVUS_MALE_REPLICA_ID`, `TAVUS_MALE_PERSONA_ID`, `TAVUS_WEBHOOK_SECRET` | Strictly validates owned persisted interview UUID first (`400`/`404`/`403`), then returns `503` when Tavus credentials are unset. |
| **Google OAuth (OIDC)** | `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID` | Returns `503` if unconfigured. Rejects arbitrary `accessToken`-only payloads with `401`. |
