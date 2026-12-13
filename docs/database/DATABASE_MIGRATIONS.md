# InterviewPilot AI — Database Migrations Guide

## 1. Migration Tooling & Policy

- **Engine**: Flyway (`org.flywaydb:flyway-core` + `flyway-database-postgresql`) running automatically on Spring Boot startup.
- **Schema Validation**: `spring.jpa.hibernate.ddl-auto=validate` guarantees JPA entities match the migrated PostgreSQL schema without allowing Hibernate to auto-alter tables.
- **Location**: `backend/src/main/resources/db/migration/`
- **Current Version**: **V17**

## 2. Applied Migration Inventory (V1–V17)

| Version | File | Scope |
| --- | --- | --- |
| V1 | `V1__identity_and_billing_schema.sql` | Users, roles, user_roles, sessions, refresh tokens, plans, subscriptions, coupons, payments, webhooks, refunds, invoices, entitlements, audit logs. |
| V2 | `V2__learning_assessment_and_interview_schema.sql` | Aptitude, core subjects, learning hub, DSA, system design, interviews, notifications, activity. |
| V3–V4 | `V3__...`, `V4__...` | Baseline roles, plans, coupons, catalog seeding, and schema extensions. |
| V5–V14 | `V5__...` through `V14__ai_resume_studio.sql` | Career roadmaps, DSA bank, weekly contests, LLD/HLD platforms, managerial interviews, personalized learning, real-time interviews, AI assistant, AI Resume Studio. |
| V15 | `V15__admin_rbac_support_and_settings.sql` | Granular `permissions`, `role_permissions`, `support_tickets`, `support_ticket_notes`, `admin_notifications`, `platform_settings`, and content lifecycle statuses. |
| V16 | `V16__admin_mfa_and_auth_security.sql` | `user_mfa_credentials` (AES-256-GCM encrypted TOTP secret), `user_mfa_recovery_codes` (SHA-256 hashes), `admin_mfa_challenges` (single-use login challenges). |
| V17 | `V17__platform_analytics_events_and_telemetry.sql` | `platform_events` (idempotent `event_key`, UTC timestamps, indexed by `(event_type, created_at)`, `(user_id, created_at)`, `(created_at)`). |

## 3. Mandatory Migration Rules

1. **Never edit, rename, or delete an applied migration file** (`V1`–`V17`). Doing so causes Flyway checksum validation failures on startup.
2. **Forward-only additive changes**: New schema changes must be added as `V18__<description>.sql` using `IF NOT EXISTS` and safe defaults so existing data is preserved.
3. **Compatibility**: Ensure new SQL runs cleanly on both PostgreSQL 16 (production/local) and H2 PostgreSQL compatibility mode (automated test suite).
4. **Pre-migration backup**: Always run `./deploy/scripts/backup_postgres.sh` before deploying a new migration to staging or production.

## 4. Verification Commands

```bash
# Inspect applied migrations on PostgreSQL
psql "$SPRING_DATASOURCE_URL" -c "SELECT installed_rank, version, description, success, installed_on FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 10;"

# Verify clean-database + existing-database migration via automated tests
mvn -B -f backend/pom.xml test -Dtest="SchemaAndContextSmokeTest,EnterpriseAdminRbacVerificationTest"
```

## 5. Rollback & Recovery Strategy

- Because Flyway Community uses forward-only migrations:
  - **Minor schema bug**: Author a corrective forward migration (`V18__...`) rather than mutating history.
  - **Catastrophic release failure**: Stop backend traffic, restore the pre-deployment PostgreSQL backup via `./deploy/scripts/restore_postgres.sh <dump-file>`, and redeploy the previous backend release tag.
- Regularly test backup restoration in staging with `./deploy/scripts/verify_backup_restore.sh`.
