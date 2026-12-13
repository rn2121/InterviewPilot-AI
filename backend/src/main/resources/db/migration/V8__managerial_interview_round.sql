-- =============================================================================
-- V8: Resume-Based Managerial Interview Round (Working Professionals Only)
-- Strictly additive migration extending existing AI Mock Interview tables.
-- Compatible with PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

-- 1. Privately stored user resumes + structured analysis (never publicly exposed)
CREATE TABLE user_resumes (
    id                      UUID PRIMARY KEY,
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_filename       VARCHAR(255) NOT NULL,
    content_type            VARCHAR(120) NOT NULL,
    file_extension          VARCHAR(16) NOT NULL,
    file_size_bytes         BIGINT NOT NULL,
    sha256_hash             VARCHAR(64) NOT NULL,
    storage_provider        VARCHAR(20) NOT NULL DEFAULT 'LOCAL',
    storage_key             VARCHAR(512) NOT NULL,
    extracted_char_count    INT NOT NULL DEFAULT 0,
    extracted_text_summary  TEXT,
    parsed_profile_json     TEXT NOT NULL,
    confirmed_profile_json  TEXT,
    status                  VARCHAR(32) NOT NULL DEFAULT 'PARSED'
                            CHECK (status IN ('PARSED', 'CONFIRMED', 'DELETED')),
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    confirmed_at            TIMESTAMPTZ,
    expires_at              TIMESTAMPTZ,
    deleted_at              TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_user_resumes_user_active ON user_resumes(user_id, is_active, created_at DESC);

-- 2. Managerial Interview Session extension linked 1:1 to core `interviews` table
CREATE TABLE managerial_interview_sessions (
    interview_id                  UUID PRIMARY KEY REFERENCES interviews(id) ON DELETE CASCADE,
    user_id                       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resume_id                     UUID REFERENCES user_resumes(id) ON DELETE SET NULL,
    verified_profile_type         VARCHAR(60) NOT NULL,
    verified_experience_band      VARCHAR(60) NOT NULL,
    target_role                   VARCHAR(120) NOT NULL,
    difficulty                    VARCHAR(30) NOT NULL DEFAULT 'Moderate',
    duration_minutes              INT NOT NULL DEFAULT 30,
    has_people_management_signals BOOLEAN NOT NULL DEFAULT FALSE,
    engine_mode                   VARCHAR(40) NOT NULL DEFAULT 'real_ai_backend',
    ai_provider_label             VARCHAR(60) NOT NULL DEFAULT 'deterministic',
    confirmed_profile_snapshot    TEXT NOT NULL,
    interview_state_json          TEXT NOT NULL,
    current_category              VARCHAR(80) NOT NULL DEFAULT 'Professional Introduction',
    questions_asked               INT NOT NULL DEFAULT 1,
    created_at                    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_managerial_sessions_user ON managerial_interview_sessions(user_id, created_at DESC);

-- 3. Structured Managerial Evaluation Reports linked 1:1 to `interview_reports`
CREATE TABLE managerial_interview_reports (
    report_id           UUID PRIMARY KEY REFERENCES interview_reports(id) ON DELETE CASCADE,
    interview_id        UUID NOT NULL UNIQUE REFERENCES interviews(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resume_id           UUID REFERENCES user_resumes(id) ON DELETE SET NULL,
    overall_score       INT NOT NULL DEFAULT 0,
    engine_mode         VARCHAR(40) NOT NULL DEFAULT 'real_ai_backend',
    report_payload_json TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_managerial_reports_user ON managerial_interview_reports(user_id, created_at DESC);
