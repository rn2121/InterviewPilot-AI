-- =============================================================================
-- V9: Personalized Topic Learning, Revision Tracking & Workspace Progress
-- Strictly additive migration preserving all existing user data and modules.
-- Compatible with PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

-- 1. Unified per-topic Learn / Revision / Test mastery progress
CREATE TABLE IF NOT EXISTS user_topic_learning_progress (
    id                 UUID PRIMARY KEY,
    user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module_key         VARCHAR(40) NOT NULL,  -- HLD | LLD | CORE_SUBJECTS | APTITUDE | DSA
    topic_key          VARCHAR(120) NOT NULL,
    topic_title        VARCHAR(200) NOT NULL,
    learn_status       VARCHAR(24) NOT NULL DEFAULT 'NOT_STARTED'
                       CHECK (learn_status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')),
    learn_completed_at TIMESTAMPTZ,
    revision_status    VARCHAR(24) NOT NULL DEFAULT 'NOT_STARTED'
                       CHECK (revision_status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')),
    revision_count     INTEGER NOT NULL DEFAULT 0,
    last_revised_at    TIMESTAMPTZ,
    test_attempts      INTEGER NOT NULL DEFAULT 0,
    best_test_score    INTEGER,
    last_test_score    INTEGER,
    last_tested_at     TIMESTAMPTZ,
    completion_status  VARCHAR(24) NOT NULL DEFAULT 'NOT_STARTED'
                       CHECK (completion_status IN ('NOT_STARTED', 'IN_PROGRESS', 'NEEDS_IMPROVEMENT', 'COMPLETED')),
    last_activity_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, module_key, topic_key)
);
CREATE INDEX IF NOT EXISTS idx_topic_learning_user_mod
    ON user_topic_learning_progress(user_id, module_key, last_activity_at DESC);

-- 2. Recorded revision activity log (backs revision progress and report trends)
CREATE TABLE IF NOT EXISTS user_revision_events (
    id               UUID PRIMARY KEY,
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module_key       VARCHAR(40) NOT NULL,
    topic_key        VARCHAR(120) NOT NULL,
    topic_title      VARCHAR(200) NOT NULL,
    notes_reviewed   TEXT,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_revision_events_user
    ON user_revision_events(user_id, created_at DESC);
