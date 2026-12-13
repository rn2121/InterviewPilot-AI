# InterviewPilot AI — Production Operations Runbook

## 1. Health Checks & Monitoring

- **Public Liveness**: `GET /actuator/health` (returns `{"status":"UP"}` without exposing internal DB details in `prod`).
- **Founder System Health Dashboard**: `/admin/system-health` (`GET /api/v1/admin/system-health`, requires `SETTINGS_MANAGE` or `AUDIT_READ`). Shows live HikariCP pool usage, HTTP 2xx/4xx/5xx counts & error rate, avg/p95 latency, slowest normalized endpoints, 24h/7d failed auth attempts, 7d payment webhook failures, and scheduled task statuses.
- **External Monitoring Integration (Manual Setup Required)**:
  - Wire container JSON logs to CloudWatch / GCP Cloud Logging / Loki using the `%X{correlationId}` field.
  - Connect Sentry or Datadog APM for real-time 5xx alerting, and configure uptime checks against `/actuator/health`.

## 2. Database Backups & Restore Verification

- **Automated Backup**: Schedule `./deploy/scripts/backup_postgres.sh` daily (cron / managed RDS/Cloud SQL automated snapshots) with `BACKUP_RETENTION_DAYS=14` and offsite encrypted storage.
- **Restore Procedure**:
  ```bash
  # Stop backend traffic first
  docker compose -f docker-compose.prod.yml stop backend
  ./deploy/scripts/restore_postgres.sh deploy/backups/<backup-file>.dump
  docker compose -f docker-compose.prod.yml start backend
  ```
- **Restore Drill**: Run `./deploy/scripts/verify_backup_restore.sh` monthly in staging to validate backup integrity and SHA-256 checksums.

## 3. Incident Response Procedures

### A. Elevated 5xx Errors or Slow Endpoints
1. Open `/admin/system-health` to inspect `httpTelemetry.slowestEndpoints` and HikariCP `activeConnections` / `threadsAwaitingConnection`.
2. Correlate failing requests via `X-Correlation-Id` in backend logs.
3. If DB pool is saturated, verify slow SQL queries in PostgreSQL `pg_stat_activity` and check Redis connectivity.

### B. Payment Webhook Failures or Reconciliation Mismatches
1. Open `/admin/payments` and inspect `Webhook Reconciliation` (`invalidOrFailedWebhookEvents`) and transaction statuses (`PENDING` / `FAILED`).
2. Verify `RAZORPAY_WEBHOOK_SECRET` matches the Razorpay Dashboard webhook configuration.
3. Re-deliver failed webhooks safely from Razorpay Dashboard — `payment_events.gateway_event_id` ensures duplicate deliveries are idempotently ignored.

### C. Admin Account Lockout or Lost MFA Device
1. **Password Lockout (5 failed attempts)**: Automatically expires after 15 minutes, or reset password via `/forgot-password?portal=admin` (which revokes all prior sessions).
2. **Lost Authenticator App**: Sign in at `/admin/login` and click **Use a recovery code instead** using one of the 8 single-use recovery codes saved during enrollment, then regenerate codes or re-enroll in `/admin/settings`.
3. **All Recovery Codes Lost (Emergency Break-Glass — DBA Only)**:
   - Require explicit Founder authorization, verify identity out-of-band, and clear ONLY that user's rows in `user_mfa_credentials` and `user_mfa_recovery_codes` so the next login under `auth.admin_mfa_required=true` enforces fresh MFA enrollment. Never disable `admin.bootstrap.completed`.

### D. Suspicious Login Activity or Compromised Account
1. Open `/admin/audit-logs` and filter by `ADMIN_LOGIN_FAILED` or `ADMIN_MFA_FAILED`.
2. Suspend compromised non-last-admin accounts via `/admin/users` (immediately revokes all active JWT sessions and refresh tokens).
3. Rotate `JWT_SECRET` (invalidates all active access tokens globally) if signing key exposure is suspected. Never rotate `ADMIN_MFA_ENCRYPTION_KEY` without re-encrypting `user_mfa_credentials.secret_ciphertext`.

## 4. Scheduled Maintenance Tasks

- **Platform Event Retention (`platformEventRetentionCleanup`)**: Runs daily at `03:30 UTC`, pruning `platform_events` older than `platform_settings['analytics.event_retention_days']` (default `180` days).
- **Stale Pending Payment Expiry (`expireStalePendingOrders`)**: Runs every 5 minutes, transitioning expired `PENDING` orders to `EXPIRED`.
