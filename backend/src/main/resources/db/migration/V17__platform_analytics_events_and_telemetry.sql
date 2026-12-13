-- =============================================================================
-- V17: Server-Side Platform Analytics Events & Retention Policy.
--
-- Forward-only migration: preserves all existing users, roles, permissions,
-- MFA credentials, payments, subscriptions, entitlements, learning progress,
-- and V1-V16 objects. Compatible with PostgreSQL 16 and H2 PostgreSQL mode.
-- =============================================================================

CREATE TABLE IF NOT EXISTS platform_events (
    id            UUID PRIMARY KEY,
    event_key     VARCHAR(160) UNIQUE,
    event_type    VARCHAR(64) NOT NULL,
    user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
    entity_type   VARCHAR(64),
    entity_id     VARCHAR(128),
    source        VARCHAR(40) NOT NULL DEFAULT 'BACKEND',
    amount_inr    INT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_events_type_created
    ON platform_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_events_user_created
    ON platform_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_events_created
    ON platform_events (created_at DESC);
