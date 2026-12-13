-- =============================================================================
-- V16: Enterprise Admin MFA (Encrypted TOTP Secrets, Hashed Recovery Codes,
--      and Short-Lived Single-Use Admin Login MFA Challenges).
--
-- Forward-only migration: preserves all existing users, roles, permissions,
-- payments, subscriptions, entitlements, learning progress, and V1-V15 objects.
-- Compatible with both PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

CREATE TABLE IF NOT EXISTS user_mfa_credentials (
    user_id            UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_ciphertext  TEXT NOT NULL,
    enabled            BOOLEAN NOT NULL DEFAULT FALSE,
    enrolled_at        TIMESTAMPTZ,
    last_verified_step BIGINT,
    failed_attempts    INT NOT NULL DEFAULT 0,
    locked_until       TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_mfa_recovery_codes (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash  VARCHAR(128) NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_mfa_recovery_codes_user_used
    ON user_mfa_recovery_codes (user_id, used_at);

CREATE TABLE IF NOT EXISTS admin_mfa_challenges (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(128) NOT NULL UNIQUE,
    purpose     VARCHAR(30) NOT NULL DEFAULT 'LOGIN_VERIFY',
    remember_me BOOLEAN NOT NULL DEFAULT FALSE,
    ip_address  VARCHAR(64),
    user_agent  VARCHAR(300),
    attempts    INT NOT NULL DEFAULT 0,
    expires_at  TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_admin_mfa_challenges_user_expires
    ON admin_mfa_challenges (user_id, expires_at);
