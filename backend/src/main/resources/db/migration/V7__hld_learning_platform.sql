-- =============================================================================
-- V7: Complete High-Level Design (HLD) Learning, Interview Prep & Practice Platform
-- Strictly additive migration for HLD module (leaves LLD and all other modules intact).
-- Compatible with PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

-- 1. HLD Curriculum Modules (13 major learning topics)
CREATE TABLE hld_topics (
    id                VARCHAR(80) PRIMARY KEY,
    slug              VARCHAR(80) NOT NULL UNIQUE,
    module_number     INT NOT NULL,
    title             VARCHAR(180) NOT NULL,
    subtitle          VARCHAR(300) NOT NULL,
    description       TEXT NOT NULL,
    estimated_minutes INT NOT NULL DEFAULT 35,
    sort_order        INT NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. HLD Detailed Concept Lessons (every concept has a dedicated learning page)
CREATE TABLE hld_concepts (
    id                VARCHAR(100) PRIMARY KEY,
    topic_id          VARCHAR(80) NOT NULL REFERENCES hld_topics(id) ON DELETE CASCADE,
    slug              VARCHAR(100) NOT NULL UNIQUE,
    category_group    VARCHAR(80),
    title             VARCHAR(200) NOT NULL,
    difficulty        VARCHAR(20) NOT NULL DEFAULT 'Intermediate',
    read_minutes      INT NOT NULL DEFAULT 12,
    sort_order        INT NOT NULL DEFAULT 0,
    summary           TEXT NOT NULL,
    content_json      TEXT NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_hld_concepts_topic ON hld_concepts(topic_id, sort_order);

-- 3. HLD Interview Preparation Question Bank (11 categories)
CREATE TABLE hld_interview_questions (
    id                       VARCHAR(100) PRIMARY KEY,
    category                 VARCHAR(100) NOT NULL,
    topic_slug               VARCHAR(100) NOT NULL,
    difficulty               VARCHAR(20) NOT NULL DEFAULT 'Medium',
    question_title           VARCHAR(300) NOT NULL,
    what_interviewer_expects TEXT NOT NULL,
    detailed_explanation     TEXT NOT NULL,
    step_by_step_json        TEXT NOT NULL,
    interview_ready_answer   TEXT NOT NULL,
    real_world_example       TEXT NOT NULL,
    diagram_mermaid          TEXT,
    trade_offs_json          TEXT NOT NULL,
    follow_up_json           TEXT NOT NULL,
    common_mistakes_json     TEXT NOT NULL,
    sort_order               INT NOT NULL DEFAULT 0,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_hld_iq_category ON hld_interview_questions(category, sort_order);

-- 4. HLD Real-World System Design Examples (16 complete 10-step walkthroughs)
CREATE TABLE hld_design_examples (
    id                      VARCHAR(100) PRIMARY KEY,
    problem_id              VARCHAR(80) NOT NULL,
    slug                    VARCHAR(100) NOT NULL UNIQUE,
    title                   VARCHAR(200) NOT NULL,
    subtitle                VARCHAR(300) NOT NULL,
    difficulty              VARCHAR(20) NOT NULL DEFAULT 'Hard',
    estimated_minutes       INT NOT NULL DEFAULT 50,
    concepts_covered_json   TEXT NOT NULL,
    walkthrough_json        TEXT NOT NULL,
    sort_order              INT NOT NULL DEFAULT 0,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_hld_examples_sort ON hld_design_examples(sort_order, id);

-- 5. HLD Practice & Assessment Exercises (8 exercise types)
CREATE TABLE hld_practice_exercises (
    id                    VARCHAR(100) PRIMARY KEY,
    exercise_type         VARCHAR(40) NOT NULL,
    topic_slug            VARCHAR(100) NOT NULL,
    difficulty            VARCHAR(20) NOT NULL DEFAULT 'Medium',
    title                 VARCHAR(240) NOT NULL,
    prompt                TEXT NOT NULL,
    diagram_mermaid       TEXT,
    options_json          TEXT,
    correct_option_index  INT,
    model_answer          TEXT NOT NULL,
    detailed_explanation  TEXT NOT NULL,
    rubric_keywords_json  TEXT,
    linked_example_id     VARCHAR(100),
    sort_order            INT NOT NULL DEFAULT 0,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_hld_practice_type ON hld_practice_exercises(exercise_type, sort_order);

-- 6. User Progress: HLD Concepts
CREATE TABLE user_hld_concept_progress (
    id                    UUID PRIMARY KEY,
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    concept_id            VARCHAR(100) NOT NULL REFERENCES hld_concepts(id) ON DELETE CASCADE,
    completed             BOOLEAN NOT NULL DEFAULT FALSE,
    reading_progress_pct  INT NOT NULL DEFAULT 0,
    notes                 TEXT,
    completed_at          TIMESTAMPTZ,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_hld_concept UNIQUE (user_id, concept_id)
);
CREATE INDEX idx_user_hld_concept_user ON user_hld_concept_progress(user_id, updated_at DESC);

-- 7. User Progress: HLD Interview Questions
CREATE TABLE user_hld_question_progress (
    id                UUID PRIMARY KEY,
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id       VARCHAR(100) NOT NULL REFERENCES hld_interview_questions(id) ON DELETE CASCADE,
    practiced         BOOLEAN NOT NULL DEFAULT FALSE,
    confidence_level  VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    notes             TEXT,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_hld_question UNIQUE (user_id, question_id)
);
CREATE INDEX idx_user_hld_question_user ON user_hld_question_progress(user_id, updated_at DESC);

-- 8. User Progress: HLD Real-World Design Examples
CREATE TABLE user_hld_example_progress (
    id                UUID PRIMARY KEY,
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    example_id        VARCHAR(100) NOT NULL REFERENCES hld_design_examples(id) ON DELETE CASCADE,
    completed         BOOLEAN NOT NULL DEFAULT FALSE,
    current_step      INT NOT NULL DEFAULT 1,
    notes             TEXT,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_hld_example UNIQUE (user_id, example_id)
);
CREATE INDEX idx_user_hld_example_user ON user_hld_example_progress(user_id, updated_at DESC);

-- 9. User Attempts: HLD Practice & Assessment
CREATE TABLE user_hld_practice_attempts (
    id                    UUID PRIMARY KEY,
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id           VARCHAR(100) NOT NULL REFERENCES hld_practice_exercises(id) ON DELETE CASCADE,
    selected_option_index INT,
    submitted_text        TEXT,
    diagram_mermaid       TEXT,
    is_correct            BOOLEAN NOT NULL DEFAULT FALSE,
    score                 INT NOT NULL DEFAULT 0,
    max_score             INT NOT NULL DEFAULT 100,
    feedback_json         TEXT NOT NULL,
    attempted_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_user_hld_attempts_user ON user_hld_practice_attempts(user_id, attempted_at DESC);

-- 10. User Submissions: Full HLD System Design Architecture Assignments (all 16 systems + diagram uploads)
CREATE TABLE hld_design_submissions (
    id                     UUID PRIMARY KEY,
    user_id                UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    example_id             VARCHAR(100) NOT NULL REFERENCES hld_design_examples(id) ON DELETE CASCADE,
    design_notes           TEXT NOT NULL,
    diagram_mermaid        TEXT,
    diagram_json           TEXT,
    diagram_file_name      VARCHAR(240),
    diagram_file_data      TEXT,
    evaluation_rubric_json TEXT NOT NULL,
    is_complete            BOOLEAN NOT NULL DEFAULT FALSE,
    score                  INT NOT NULL DEFAULT 0,
    submitted_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_hld_submissions_user_ex ON hld_design_submissions(user_id, example_id, submitted_at DESC);
