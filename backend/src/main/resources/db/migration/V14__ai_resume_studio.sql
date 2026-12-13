-- =============================================================================
-- V14: Complete AI Resume Studio Schema
--
-- Forward-only migration: preserves all existing users, user_resumes,
-- interviews, and V1-V13 schema objects untouched.
-- Compatible with both PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Resume Template Catalog (8 distinct original layouts)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resume_templates (
    id                  VARCHAR(64) PRIMARY KEY,
    name                VARCHAR(120) NOT NULL,
    short_description   TEXT NOT NULL,
    category            VARCHAR(60) NOT NULL,
    candidate_level     VARCHAR(40) NOT NULL,
    layout_type         VARCHAR(60) NOT NULL,
    ats_compatibility   VARCHAR(40) NOT NULL,
    ats_score_rating    INTEGER NOT NULL DEFAULT 95,
    ats_notes           TEXT NOT NULL,
    filter_tags_json    TEXT NOT NULL DEFAULT '[]',
    default_accent      VARCHAR(24) NOT NULL DEFAULT '#6D28D9',
    default_font        VARCHAR(40) NOT NULL DEFAULT 'Inter',
    is_premium          BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 2. User-Owned Resume Documents & Multiple Versions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resume_documents (
    id                      UUID PRIMARY KEY,
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title                   VARCHAR(180) NOT NULL,
    target_role             VARCHAR(120) NOT NULL DEFAULT 'Software Engineer',
    experience_mode         VARCHAR(30) NOT NULL DEFAULT 'FRESHER',
    template_id             VARCHAR(64) NOT NULL DEFAULT 'classic-ats',
    source_type             VARCHAR(30) NOT NULL DEFAULT 'BUILDER',
    original_file_key       VARCHAR(512),
    original_file_name      VARCHAR(200),
    original_mime_type      VARCHAR(140),
    original_file_size      BIGINT,
    original_sha256         VARCHAR(64),
    extracted_text          TEXT,
    parsing_warnings_json   TEXT NOT NULL DEFAULT '[]',
    parsed_confirmed        BOOLEAN NOT NULL DEFAULT TRUE,
    structured_data_json    TEXT NOT NULL,
    style_config_json       TEXT NOT NULL,
    section_order_json      TEXT NOT NULL,
    latest_ats_score        INTEGER,
    latest_analysis_id      UUID,
    parent_version_id       UUID,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_resume_documents_user_updated
    ON resume_documents (user_id, updated_at DESC);

-- -----------------------------------------------------------------------------
-- 3. Explainable ATS & Resume Quality Analyses (History per Version)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resume_analyses (
    id                      UUID PRIMARY KEY,
    resume_id               UUID NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    analysis_mode           VARCHAR(40) NOT NULL,
    ai_provider             VARCHAR(40),
    ai_model                VARCHAR(80),
    ats_score               INTEGER NOT NULL,
    ats_breakdown_json      TEXT NOT NULL DEFAULT '[]',
    section_scores_json     TEXT NOT NULL DEFAULT '[]',
    strengths_json          TEXT NOT NULL DEFAULT '[]',
    critical_issues_json    TEXT NOT NULL DEFAULT '[]',
    improvements_json       TEXT NOT NULL DEFAULT '[]',
    keyword_analysis_json   TEXT NOT NULL DEFAULT '{}',
    formatting_issues_json  TEXT NOT NULL DEFAULT '[]',
    next_steps_json         TEXT NOT NULL DEFAULT '[]',
    summary_text            TEXT,
    methodology_note        TEXT NOT NULL,
    provider_notice         TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_resume_analyses_resume_created
    ON resume_analyses (resume_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_resume_analyses_user_created
    ON resume_analyses (user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Stateful Section-Level Suggestions (Accept / Reject / Manual Edit)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resume_suggestions (
    id                      UUID PRIMARY KEY,
    analysis_id             UUID NOT NULL REFERENCES resume_analyses(id) ON DELETE CASCADE,
    resume_id               UUID NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    section_key             VARCHAR(60) NOT NULL,
    section_label           VARCHAR(100) NOT NULL,
    priority                VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    current_content         TEXT,
    detected_issues_json    TEXT NOT NULL DEFAULT '[]',
    explanation             TEXT NOT NULL,
    suggested_improvement   TEXT NOT NULL,
    suggested_replacement   TEXT,
    status                  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    applied_content         TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_resume_suggestions_analysis
    ON resume_suggestions (analysis_id, priority);

CREATE INDEX IF NOT EXISTS idx_resume_suggestions_resume_user
    ON resume_suggestions (resume_id, user_id);

-- -----------------------------------------------------------------------------
-- 5. Job Description Matching Reports
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resume_jd_matches (
    id                              UUID PRIMARY KEY,
    resume_id                       UUID NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
    user_id                         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_role                     VARCHAR(120) NOT NULL,
    job_description                 TEXT NOT NULL,
    relevance_score                 INTEGER NOT NULL,
    keyword_coverage_percent        INTEGER NOT NULL,
    matching_skills_json            TEXT NOT NULL DEFAULT '[]',
    missing_unverified_skills_json  TEXT NOT NULL DEFAULT '[]',
    relevant_experience_json        TEXT NOT NULL DEFAULT '[]',
    experience_gaps_json            TEXT NOT NULL DEFAULT '[]',
    recommendations_json            TEXT NOT NULL DEFAULT '[]',
    analysis_mode                   VARCHAR(40) NOT NULL,
    provider_notice                 TEXT,
    created_at                      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_resume_jd_matches_resume_created
    ON resume_jd_matches (resume_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Resume Export Audit Log (PDF & DOCX with text-verification flag)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resume_exports (
    id              UUID PRIMARY KEY,
    resume_id       UUID NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    format          VARCHAR(16) NOT NULL,
    template_id     VARCHAR(64) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    text_verified   BOOLEAN NOT NULL DEFAULT TRUE,
    exported_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_resume_exports_user_time
    ON resume_exports (user_id, exported_at DESC);
