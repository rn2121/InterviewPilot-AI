-- =============================================================================
-- V15: Enterprise Admin RBAC, Permissions, Support Desk, Admin Notifications,
--      Platform Settings, and Content Publishing Statuses.
--
-- Forward-only migration: preserves all existing users, roles, payments,
-- subscriptions, entitlements, content, contests, and V1-V14 schema objects.
-- Compatible with both PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Granular Permissions & Role-Permission Mappings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS permissions (
    id          VARCHAR(64) PRIMARY KEY,
    name        VARCHAR(64) NOT NULL UNIQUE,
    category    VARCHAR(40) NOT NULL,
    description TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id VARCHAR(64) NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    assigned_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_perm
    ON role_permissions (permission_id);

-- -----------------------------------------------------------------------------
-- 2. Support Tickets & Internal-Only Admin/Support Notes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_tickets (
    id                  UUID PRIMARY KEY,
    user_id             UUID REFERENCES users(id) ON DELETE SET NULL,
    user_email          VARCHAR(255) NOT NULL,
    user_name           VARCHAR(150),
    subject             VARCHAR(200) NOT NULL,
    category            VARCHAR(60) NOT NULL DEFAULT 'GENERAL',
    priority            VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    status              VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    message             TEXT NOT NULL,
    assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    public_response     TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_updated
    ON support_tickets (status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user
    ON support_tickets (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS support_ticket_notes (
    id             UUID PRIMARY KEY,
    ticket_id      UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    internal_only  BOOLEAN NOT NULL DEFAULT TRUE,
    note           TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_support_ticket_notes_ticket
    ON support_ticket_notes (ticket_id, created_at ASC);

-- -----------------------------------------------------------------------------
-- 3. Administrative Platform Notifications
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_notifications (
    id          UUID PRIMARY KEY,
    event_type  VARCHAR(50) NOT NULL,
    severity    VARCHAR(20) NOT NULL DEFAULT 'INFO',
    title       VARCHAR(200) NOT NULL,
    message     TEXT NOT NULL,
    target_type VARCHAR(60),
    target_id   VARCHAR(120),
    read_flag   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_read_created
    ON admin_notifications (read_flag, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Platform Configuration Settings & Bootstrap Lock
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_settings (
    setting_key        VARCHAR(120) PRIMARY KEY,
    setting_value      TEXT NOT NULL,
    category           VARCHAR(40) NOT NULL DEFAULT 'GENERAL',
    description        TEXT,
    updated_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 5. Content Lifecycle Statuses (DRAFT | PUBLISHED | ARCHIVED)
--    Non-destructive: defaults existing live content to PUBLISHED.
-- -----------------------------------------------------------------------------
ALTER TABLE aptitude_tests ADD COLUMN IF NOT EXISTS content_status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED';
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS content_status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED';
ALTER TABLE subject_topics ADD COLUMN IF NOT EXISTS content_status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED';
ALTER TABLE resume_templates ADD COLUMN IF NOT EXISTS content_status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED';
ALTER TABLE resume_templates ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT TRUE;
