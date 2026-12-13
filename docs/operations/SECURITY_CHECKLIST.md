# InterviewPilot AI — Production Security Checklist

## 1. Authentication & Session Security
- [x] BCrypt (strength 12) password hashing — never plaintext.
- [x] Short-lived signed JWT access tokens (`900s`) + rotating SHA-256 hashed refresh tokens with family-wide replay/theft revocation.
- [x] Account lockout after 5 failed login attempts (15-minute cooldown) on both customer and admin login.
- [x] Immediate session invalidation on logout, password reset, password change, and admin account suspension.
- [x] Public `/api/v1/auth/signup` and Google OAuth signup strictly assign `USER` role only.
- [ ] **Production action required**: Set `JWT_SECRET` (48+ random bytes), `APP_REQUIRE_EMAIL_VERIFICATION=true`, and configure SMTP for verification/reset links.

## 2. Dual-Portal Separation & RBAC
- [x] Customer UI (`/login`, `/signup`, `/dashboard/**`) exposes zero Admin/Founder login links or administrative navigation.
- [x] Dedicated Admin Login (`/admin/login`) has zero public registration or customer Google registration controls.
- [x] Verified Founder/Admin portal selector (`/portal-select`) is computed from backend-authoritative `availablePortals` + `roles` + `permissions` (zero hardcoded email checks) and protected by `AdminProtectedRoute`.
- [x] Backend `JwtAuthenticationFilter` loads live account status, `ROLE_*`, and all 17 granular permissions from PostgreSQL on every request (stale JWTs or frontend tampering cannot escalate privileges).
- [x] Every `/api/v1/admin/**` endpoint enforces both URL role matchers (`SecurityConfig`) and method-level `@PreAuthorize` checks.
- [x] Admin bootstrap permanently locks via `platform_settings['admin.bootstrap.completed'] = true` and cannot be reopened via the API.
- [x] Self-demotion, self-suspension, and demoting/suspending the last active `ADMIN` are blocked server-side.

## 3. Administrator MFA (TOTP)
- [x] RFC 6238 6-digit TOTP with ±1 step tolerance and replay protection (`last_verified_step`).
- [x] TOTP secrets encrypted at rest with AES-256-GCM (`v1:<iv>:<ciphertext>`).
- [x] Single-use recovery codes and 5-minute login challenges stored solely as SHA-256 hashes.
- [x] Dedicated stricter rate limit on `/api/v1/admin/auth/**` (15 req/min default).
- [x] MFA-protected admins are blocked (`403 MFA_REQUIRED`) from bypassing MFA via `/api/v1/auth/login` or `/api/v1/auth/google`.
- [ ] **Production action required**: Inject a persistent `ADMIN_MFA_ENCRYPTION_KEY` in secrets manager, enroll Founder TOTP MFA in `/admin/settings`, and enable `auth.admin_mfa_required = true`.

## 4. Payments & Entitlements
- [x] Authoritative server-side price resolution (`AuthoritativePriceResolver`) and coupon validation.
- [x] Orders start strictly `PENDING` and never grant entitlements on frontend callback claims alone.
- [x] Razorpay client callback and webhook signatures verified via HMAC-SHA256 (`PaymentService`).
- [x] Webhook idempotency enforced via `UNIQUE(gateway_event_id)` on `payment_events`.
- [x] Zero credit card or payment instrument secrets stored in database.
- [ ] **Production action required**: Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, ensure `PAYMENT_ALLOW_LOCAL_TEST=false`, and register the HTTPS webhook URL in Razorpay Dashboard.

## 5. Infrastructure, Transport & Privacy
- [x] Stateless Bearer JWT API (`SessionCreationPolicy.STATELESS`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.
- [x] Request correlation IDs (`X-Correlation-Id` / MDC) across logs and error responses.
- [x] Actuator health details hidden publicly in `prod` (`show-details: never`); System Health endpoint restricted to `SETTINGS_MANAGE` / `AUDIT_READ`.
- [x] Audit logs and `platform_events` strip passwords, JWTs, secrets, MFA codes, recovery codes, and resume text.
- [ ] **Production action required**: Enforce HTTPS/TLS 1.2+ with valid certificates (`deploy/nginx/default-tls.conf`), restrict `APP_CORS_ALLOWED_ORIGINS` to production HTTPS origin, keep PostgreSQL (`5432`) and Redis (`6379`) strictly on private internal networks, and attach external APM/log alerting (Sentry / Datadog / Prometheus).
