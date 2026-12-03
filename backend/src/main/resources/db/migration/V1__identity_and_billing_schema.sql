-- ============================================================================
-- V1: Identity, Users, Sessions, Onboarding, Subscriptions, Payments & Entitlements
-- PostgreSQL 16+ (UTC timestamps, UUID primary keys, optimistic locking)
-- ============================================================================

CREATE TABLE roles (
    id          UUID PRIMARY KEY,
    name        VARCHAR(40) NOT NULL UNIQUE,
    description VARCHAR(255) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE users (
    id                  UUID PRIMARY KEY,
    email               VARCHAR(255) NOT NULL UNIQUE,
    password_hash       VARCHAR(255),
    auth_provider       VARCHAR(30) NOT NULL DEFAULT 'EMAIL',
    provider_subject_id VARCHAR(255),
    status              VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    email_verified      BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_count  INTEGER NOT NULL DEFAULT 0,
    locked_until        TIMESTAMPTZ,
    last_login_at       TIMESTAMPTZ,
    interview_credits   INTEGER NOT NULL DEFAULT 1,
    deleted_at          TIMESTAMPTZ,
    version             BIGINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_users_credits_non_negative CHECK (interview_credits >= 0),
    CONSTRAINT chk_users_status CHECK (status IN ('ACTIVE', 'SUSPENDED', 'LOCKED', 'DELETED'))
);
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_provider_sub ON users(auth_provider, provider_subject_id);

CREATE TABLE user_roles (
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id     UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, role_id)
);
CREATE INDEX idx_user_roles_role ON user_roles(role_id);

CREATE TABLE user_profiles (
    user_id              UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    full_name            VARCHAR(150) NOT NULL,
    avatar_url           VARCHAR(500),
    phone_number         VARCHAR(30),
    education            VARCHAR(150),
    college_or_company   VARCHAR(200),
    degree               VARCHAR(100),
    graduation_year      INTEGER,
    profile_type         VARCHAR(60) NOT NULL DEFAULT 'Working Professional',
    experience_band      VARCHAR(40) NOT NULL DEFAULT '0-2 years',
    designation          VARCHAR(150) DEFAULT 'Software Engineer',
    target_role          VARCHAR(120) DEFAULT 'Software Engineer',
    preferred_language   VARCHAR(40) NOT NULL DEFAULT 'Java',
    daily_goal_minutes   INTEGER NOT NULL DEFAULT 60,
    learning_goals       TEXT,
    onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
    version              BIGINT NOT NULL DEFAULT 0,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_preferences (
    user_id                  UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme                    VARCHAR(20) NOT NULL DEFAULT 'dark',
    daily_streak_reminders   BOOLEAN NOT NULL DEFAULT TRUE,
    interview_report_alerts  BOOLEAN NOT NULL DEFAULT TRUE,
    new_test_releases        BOOLEAN NOT NULL DEFAULT TRUE,
    weekly_progress_digest   BOOLEAN NOT NULL DEFAULT FALSE,
    email_notifications      BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE onboarding_responses (
    id                 UUID PRIMARY KEY,
    user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    profile_type       VARCHAR(60) NOT NULL,
    experience_band    VARCHAR(40) NOT NULL,
    designation        VARCHAR(150),
    preferred_language VARCHAR(40) NOT NULL,
    target_role        VARCHAR(120) NOT NULL,
    college_or_company VARCHAR(200),
    learning_goals     TEXT,
    completed_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_onboarding_user ON onboarding_responses(user_id);

CREATE TABLE user_sessions (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_family_id UUID NOT NULL,
    user_agent      VARCHAR(300),
    ip_address      VARCHAR(64),
    revoked         BOOLEAN NOT NULL DEFAULT FALSE,
    revoked_reason  VARCHAR(120),
    last_active_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_user_sessions_user ON user_sessions(user_id, revoked);
CREATE INDEX idx_user_sessions_family ON user_sessions(token_family_id);

CREATE TABLE refresh_tokens (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id      UUID NOT NULL REFERENCES user_sessions(id) ON DELETE CASCADE,
    token_family_id UUID NOT NULL,
    token_hash      VARCHAR(128) NOT NULL UNIQUE,
    replaced_by_id  UUID,
    revoked         BOOLEAN NOT NULL DEFAULT FALSE,
    used_at         TIMESTAMPTZ,
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_family ON refresh_tokens(token_family_id);

CREATE TABLE email_verification_tokens (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(128) NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_email_verif_user ON email_verification_tokens(user_id);

CREATE TABLE password_reset_tokens (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(128) NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_pwd_reset_user ON password_reset_tokens(user_id);

-- ============================================================================
-- Subscriptions, Coupons, Payments, Invoices & Centralized Entitlements
-- ============================================================================

CREATE TABLE subscription_plans (
    id              VARCHAR(80) PRIMARY KEY,
    entitlement_id  VARCHAR(80) NOT NULL UNIQUE,
    name            VARCHAR(150) NOT NULL,
    badge           VARCHAR(80),
    kind            VARCHAR(40) NOT NULL,
    billing_cycle   VARCHAR(40) NOT NULL,
    duration_days   INTEGER,
    interview_pack_credits INTEGER NOT NULL DEFAULT 0,
    price_inr       INTEGER NOT NULL,
    description     TEXT NOT NULL,
    features_json   TEXT NOT NULL,
    highlighted     BOOLEAN NOT NULL DEFAULT FALSE,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_plan_price_non_neg CHECK (price_inr >= 0)
);

CREATE TABLE subscriptions (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id             VARCHAR(80) NOT NULL REFERENCES subscription_plans(id),
    status              VARCHAR(30) NOT NULL,
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end  TIMESTAMPTZ,
    grace_period_end    TIMESTAMPTZ,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
    cancelled_at        TIMESTAMPTZ,
    version             BIGINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_sub_status CHECK (status IN ('ACTIVE', 'GRACE_PERIOD', 'CANCELLED', 'EXPIRED', 'PENDING'))
);
CREATE INDEX idx_subscriptions_user_status ON subscriptions(user_id, status);

CREATE TABLE subscription_history (
    id              UUID PRIMARY KEY,
    subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type      VARCHAR(40) NOT NULL,
    previous_status VARCHAR(30),
    new_status      VARCHAR(30) NOT NULL,
    note            VARCHAR(255),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_sub_history_sub ON subscription_history(subscription_id);

CREATE TABLE coupons (
    id                  UUID PRIMARY KEY,
    code                VARCHAR(60) NOT NULL UNIQUE,
    description         VARCHAR(255) NOT NULL,
    discount_type       VARCHAR(20) NOT NULL,
    discount_value      INTEGER NOT NULL,
    min_purchase_amount INTEGER NOT NULL DEFAULT 0,
    max_discount        INTEGER,
    max_redemptions     INTEGER,
    current_redemptions INTEGER NOT NULL DEFAULT 0,
    expires_at          TIMESTAMPTZ NOT NULL,
    active              BOOLEAN NOT NULL DEFAULT TRUE,
    version             BIGINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_coupon_type CHECK (discount_type IN ('PERCENTAGE', 'FIXED')),
    CONSTRAINT chk_coupon_val CHECK (discount_value > 0)
);

CREATE TABLE payments (
    id                  UUID PRIMARY KEY,
    order_reference     VARCHAR(80) NOT NULL UNIQUE,
    idempotency_key     VARCHAR(160) NOT NULL UNIQUE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content_id          VARCHAR(120) NOT NULL,
    content_type        VARCHAR(50) NOT NULL,
    item_title          VARCHAR(200) NOT NULL,
    item_type           VARCHAR(60) NOT NULL,
    gateway_provider    VARCHAR(40) NOT NULL DEFAULT 'RAZORPAY',
    gateway_order_id    VARCHAR(120) UNIQUE,
    gateway_payment_id  VARCHAR(120) UNIQUE,
    payment_method      VARCHAR(30) NOT NULL,
    currency            VARCHAR(10) NOT NULL DEFAULT 'INR',
    original_amount_inr INTEGER NOT NULL,
    discount_inr        INTEGER NOT NULL DEFAULT 0,
    final_amount_inr    INTEGER NOT NULL,
    coupon_code         VARCHAR(60),
    status              VARCHAR(40) NOT NULL,
    failure_reason      VARCHAR(300),
    invoice_number      VARCHAR(80) UNIQUE,
    verified_at         TIMESTAMPTZ,
    expires_at          TIMESTAMPTZ NOT NULL,
    metadata_json       TEXT,
    version             BIGINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_payment_amounts CHECK (original_amount_inr >= 0 AND discount_inr >= 0 AND final_amount_inr >= 0),
    CONSTRAINT chk_payment_status CHECK (status IN (
        'CREATED', 'PENDING', 'AUTHORIZED', 'VERIFICATION_PENDING',
        'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED', 'PARTIALLY_REFUNDED'
    ))
);
CREATE INDEX idx_payments_user_created ON payments(user_id, created_at DESC);
CREATE INDEX idx_payments_user_content ON payments(user_id, content_id, status);

CREATE TABLE payment_attempts (
    id              UUID PRIMARY KEY,
    payment_id      UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
    attempt_number  INTEGER NOT NULL,
    payment_method  VARCHAR(30) NOT NULL,
    status          VARCHAR(40) NOT NULL,
    gateway_payload TEXT,
    error_message   VARCHAR(300),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_payment_attempts_payment ON payment_attempts(payment_id);

CREATE TABLE payment_events (
    id               UUID PRIMARY KEY,
    payment_id       UUID REFERENCES payments(id) ON DELETE SET NULL,
    gateway_provider VARCHAR(40) NOT NULL,
    gateway_event_id VARCHAR(160) NOT NULL UNIQUE,
    event_type       VARCHAR(80) NOT NULL,
    signature_valid  BOOLEAN NOT NULL,
    processed        BOOLEAN NOT NULL DEFAULT FALSE,
    raw_payload      TEXT NOT NULL,
    received_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_payment_events_payment ON payment_events(payment_id);

CREATE TABLE payment_refunds (
    id                UUID PRIMARY KEY,
    payment_id        UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
    gateway_refund_id VARCHAR(120) UNIQUE,
    amount_inr        INTEGER NOT NULL,
    reason            VARCHAR(255) NOT NULL,
    status            VARCHAR(40) NOT NULL,
    revoke_access     BOOLEAN NOT NULL DEFAULT FALSE,
    initiated_by      UUID REFERENCES users(id),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_refund_amount CHECK (amount_inr > 0)
);
CREATE INDEX idx_payment_refunds_payment ON payment_refunds(payment_id);

CREATE TABLE coupon_redemptions (
    id          UUID PRIMARY KEY,
    coupon_id   UUID NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    payment_id  UUID NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
    discount_inr INTEGER NOT NULL,
    redeemed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_coupon_redemptions_user ON coupon_redemptions(user_id, coupon_id);

CREATE TABLE invoices (
    id             UUID PRIMARY KEY,
    invoice_number VARCHAR(80) NOT NULL UNIQUE,
    payment_id     UUID NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subtotal_inr   INTEGER NOT NULL,
    discount_inr   INTEGER NOT NULL DEFAULT 0,
    total_inr      INTEGER NOT NULL,
    currency       VARCHAR(10) NOT NULL DEFAULT 'INR',
    issued_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE entitlements (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content_id      VARCHAR(120) NOT NULL,
    content_type    VARCHAR(50) NOT NULL,
    source_payment_id UUID REFERENCES payments(id) ON DELETE SET NULL,
    status          VARCHAR(30) NOT NULL,
    granted_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at      TIMESTAMPTZ,
    revoked_at      TIMESTAMPTZ,
    revoke_reason   VARCHAR(255),
    version         BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT uq_entitlement_user_content_payment UNIQUE (user_id, content_id, source_payment_id),
    CONSTRAINT chk_entitlement_status CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED', 'PENDING', 'FAILED'))
);
CREATE INDEX idx_entitlements_user_content ON entitlements(user_id, content_id, status);

CREATE TABLE entitlement_history (
    id              UUID PRIMARY KEY,
    entitlement_id  UUID NOT NULL REFERENCES entitlements(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content_id      VARCHAR(120) NOT NULL,
    action          VARCHAR(40) NOT NULL,
    reason          VARCHAR(255),
    actor_user_id   UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_entitlement_history_ent ON entitlement_history(entitlement_id);
