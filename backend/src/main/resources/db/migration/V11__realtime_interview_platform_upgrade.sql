-- ============================================================================
-- InterviewPilot AI — V11: Real-Time AI Mock Interview Platform Upgrade
-- Forward-only migration adding unified 4-round session lifecycle, resume
-- linkage, workspace artifacts (code/LLD/HLD diagrams), and transparent
-- interview integrity event persistence.
-- ============================================================================

ALTER TABLE interviews DROP CONSTRAINT IF EXISTS chk_interview_status;
ALTER TABLE interviews
    ADD CONSTRAINT chk_interview_status
    CHECK (status IN ('CREATED', 'PRE_INTERVIEW_CHECK', 'READY', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'TERMINATED', 'FAILED', 'CANCELLED'));

ALTER TABLE interviews ADD COLUMN IF NOT EXISTS round_type VARCHAR(30);
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS resume_id UUID REFERENCES user_resumes(id) ON DELETE SET NULL;
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS lifecycle_state VARCHAR(40) NOT NULL DEFAULT 'IN_PROGRESS';
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS pre_check_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS workspace_artifact_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS active_problem_json TEXT;
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS violation_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS max_violations INTEGER NOT NULL DEFAULT 3;
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS termination_reason VARCHAR(500);
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS hints_requested INTEGER NOT NULL DEFAULT 0;
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS code_executions_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_interviews_user_lifecycle
    ON interviews (user_id, lifecycle_state, started_at DESC);

CREATE TABLE IF NOT EXISTS interview_integrity_events (
    id                UUID PRIMARY KEY,
    interview_id      UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type        VARCHAR(60) NOT NULL,
    severity          VARCHAR(20) NOT NULL DEFAULT 'WARNING',
    details_json      TEXT NOT NULL DEFAULT '{}',
    violation_number  INTEGER NOT NULL DEFAULT 0,
    action_taken      VARCHAR(40) NOT NULL DEFAULT 'LOGGED',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_integrity_events_interview
    ON interview_integrity_events (interview_id, created_at ASC);

ALTER TABLE interview_reports ADD COLUMN IF NOT EXISTS round_type VARCHAR(30);
ALTER TABLE interview_reports ADD COLUMN IF NOT EXISTS integrity_summary_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE interview_reports ADD COLUMN IF NOT EXISTS missed_opportunities_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE interview_reports ADD COLUMN IF NOT EXISTS suggested_topics_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE interview_reports ADD COLUMN IF NOT EXISTS workspace_snapshot_json TEXT NOT NULL DEFAULT '{}';
