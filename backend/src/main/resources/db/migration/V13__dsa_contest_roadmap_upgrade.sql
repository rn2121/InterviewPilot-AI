-- =============================================================================
-- V13: Production Upgrade for DSA Practice, Recurring Weekly Contests
--      (Saturday 7:00 PM IST & Sunday 10:00 AM IST + Notifications + Integrity),
--      and Detailed Actionable Career Roadmaps.
--
-- Forward-only migration: preserves all existing users, submissions, progress,
-- roadmaps, contests, and applied V1-V12 schema objects.
-- Compatible with both PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. DSA Practice metadata extensions
-- -----------------------------------------------------------------------------
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS input_format TEXT;
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS output_format TEXT;
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS edge_cases_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS estimated_minutes INTEGER NOT NULL DEFAULT 25;
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS acceptance_criteria_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS editorial_markdown TEXT;

-- -----------------------------------------------------------------------------
-- 2. Weekly Contest recurring schedule, preparation health, integrity & drafts
-- -----------------------------------------------------------------------------
ALTER TABLE coding_contests ADD COLUMN IF NOT EXISTS recurring_slot VARCHAR(40);
ALTER TABLE coding_contests ADD COLUMN IF NOT EXISTS slot_key VARCHAR(80);
ALTER TABLE coding_contests ADD COLUMN IF NOT EXISTS preparation_status VARCHAR(30) NOT NULL DEFAULT 'READY';
ALTER TABLE coding_contests ADD COLUMN IF NOT EXISTS preparation_error TEXT;
ALTER TABLE coding_contests ADD COLUMN IF NOT EXISTS violation_policy_json TEXT NOT NULL DEFAULT '{"maxWarnings":3,"requireFullscreenConsent":true,"logFullscreenExit":true,"logTabSwitch":true,"logFocusLoss":true,"penaltyAction":"WARN_AND_FLAG","preserveSubmissionsOnExit":true}';

CREATE UNIQUE INDEX IF NOT EXISTS uq_coding_contests_slot_key
    ON coding_contests (slot_key);

CREATE TABLE IF NOT EXISTS contest_integrity_events (
    id              UUID PRIMARY KEY,
    contest_id      VARCHAR(80) NOT NULL REFERENCES coding_contests(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type      VARCHAR(40) NOT NULL,
    details         TEXT,
    warning_number  INTEGER NOT NULL DEFAULT 0,
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contest_integrity_contest_user
    ON contest_integrity_events (contest_id, user_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS user_contest_notification_prefs (
    user_id               UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    in_app_enabled        BOOLEAN NOT NULL DEFAULT TRUE,
    browser_push_enabled  BOOLEAN NOT NULL DEFAULT FALSE,
    email_enabled         BOOLEAN NOT NULL DEFAULT FALSE,
    day_of_enabled        BOOLEAN NOT NULL DEFAULT TRUE,
    remind_30m_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
    remind_5m_enabled     BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS contest_notification_deliveries (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contest_id      VARCHAR(80) NOT NULL REFERENCES coding_contests(id) ON DELETE CASCADE,
    reminder_type   VARCHAR(30) NOT NULL,
    channel         VARCHAR(20) NOT NULL DEFAULT 'IN_APP',
    delivery_status VARCHAR(20) NOT NULL DEFAULT 'DELIVERED',
    notification_id UUID,
    delivered_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_contest_notif_delivery UNIQUE (user_id, contest_id, reminder_type, channel)
);

CREATE INDEX IF NOT EXISTS idx_contest_notif_deliveries_user
    ON contest_notification_deliveries (user_id, delivered_at DESC);

CREATE TABLE IF NOT EXISTS contest_code_drafts (
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contest_id  VARCHAR(80) NOT NULL REFERENCES coding_contests(id) ON DELETE CASCADE,
    problem_id  VARCHAR(80) NOT NULL REFERENCES dsa_problems(id) ON DELETE CASCADE,
    language    VARCHAR(30) NOT NULL,
    source_code TEXT NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, contest_id, problem_id, language)
);

-- -----------------------------------------------------------------------------
-- 3. Career Roadmap deep curriculum metadata, topic tracking & assessments
-- -----------------------------------------------------------------------------
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS learning_objective TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS prerequisites_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS recommended_order_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS daily_target TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS weekly_target TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS dsa_questions_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS mini_project_json TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS revision_plan TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS assessment_json TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS completion_criteria_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS expected_outcome TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS next_stage_recommendation TEXT;
ALTER TABLE roadmap_stages ADD COLUMN IF NOT EXISTS topic_details_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS user_roadmap_topic_progress (
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    roadmap_id    VARCHAR(80) NOT NULL REFERENCES career_roadmaps(id) ON DELETE CASCADE,
    stage_id      VARCHAR(100) NOT NULL REFERENCES roadmap_stages(id) ON DELETE CASCADE,
    topic_id      VARCHAR(120) NOT NULL,
    completed     BOOLEAN NOT NULL DEFAULT FALSE,
    completed_at  TIMESTAMPTZ,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, stage_id, topic_id)
);

CREATE TABLE IF NOT EXISTS user_roadmap_stage_assessments (
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    roadmap_id       VARCHAR(80) NOT NULL REFERENCES career_roadmaps(id) ON DELETE CASCADE,
    stage_id         VARCHAR(100) NOT NULL REFERENCES roadmap_stages(id) ON DELETE CASCADE,
    score_percent    INTEGER NOT NULL,
    correct_count    INTEGER NOT NULL,
    total_questions  INTEGER NOT NULL,
    passed           BOOLEAN NOT NULL,
    attempts_count   INTEGER NOT NULL DEFAULT 1,
    completed_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, stage_id)
);
