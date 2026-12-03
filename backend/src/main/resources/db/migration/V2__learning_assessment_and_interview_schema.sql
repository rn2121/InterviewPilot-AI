-- ============================================================================
-- V2: Aptitude, Core Subjects, Learning Hub, College Prep, DSA, System Design,
--     AI Mock Interviews, Bookmarks, Activity, Notifications & Admin Audit Logs
-- ============================================================================

-- --------------------------- APTITUDE ---------------------------------------
CREATE TABLE aptitude_categories (
    id           VARCHAR(60) PRIMARY KEY,
    name         VARCHAR(120) NOT NULL,
    short_name   VARCHAR(60) NOT NULL,
    description  TEXT NOT NULL,
    icon         VARCHAR(60),
    accent_color VARCHAR(40),
    sort_order   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE aptitude_topics (
    id                VARCHAR(100) PRIMARY KEY,
    category_id       VARCHAR(60) NOT NULL REFERENCES aptitude_categories(id) ON DELETE CASCADE,
    name              VARCHAR(150) NOT NULL,
    description       TEXT NOT NULL,
    estimated_minutes INTEGER NOT NULL DEFAULT 15,
    difficulty        VARCHAR(20) NOT NULL DEFAULT 'Medium',
    focus_skills_json TEXT NOT NULL DEFAULT '[]',
    sort_order        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_apt_topics_cat ON aptitude_topics(category_id);

CREATE TABLE aptitude_tests (
    id                VARCHAR(120) PRIMARY KEY,
    category_id       VARCHAR(60) NOT NULL REFERENCES aptitude_categories(id),
    topic_id          VARCHAR(100) NOT NULL REFERENCES aptitude_topics(id),
    module_kind       VARCHAR(30) NOT NULL DEFAULT 'APTITUDE',
    test_number       INTEGER NOT NULL,
    title             VARCHAR(200) NOT NULL,
    description       TEXT NOT NULL,
    question_count    INTEGER NOT NULL,
    duration_minutes  INTEGER NOT NULL,
    marks_per_question NUMERIC(6,2) NOT NULL DEFAULT 1.00,
    negative_marking  NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    total_marks       NUMERIC(8,2) NOT NULL,
    difficulty        VARCHAR(20) NOT NULL,
    pricing_tier      VARCHAR(30) NOT NULL DEFAULT 'standard',
    is_free           BOOLEAN NOT NULL DEFAULT FALSE,
    price_inr         INTEGER NOT NULL DEFAULT 0,
    tags_json         TEXT NOT NULL DEFAULT '[]',
    instructions_json TEXT NOT NULL DEFAULT '[]',
    active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_apt_tests_cat_topic ON aptitude_tests(category_id, topic_id);
CREATE INDEX idx_apt_tests_free ON aptitude_tests(is_free, active);

CREATE TABLE aptitude_questions (
    id            VARCHAR(120) PRIMARY KEY,
    topic_id      VARCHAR(100) REFERENCES aptitude_topics(id) ON DELETE SET NULL,
    topic_name    VARCHAR(150) NOT NULL,
    question_text TEXT NOT NULL,
    correct_index INTEGER NOT NULL,
    explanation   TEXT NOT NULL,
    difficulty    VARCHAR(20) NOT NULL DEFAULT 'Medium',
    shortcut_tip  TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE aptitude_options (
    id          UUID PRIMARY KEY,
    question_id VARCHAR(120) NOT NULL REFERENCES aptitude_questions(id) ON DELETE CASCADE,
    option_index INTEGER NOT NULL,
    option_text TEXT NOT NULL,
    CONSTRAINT uq_apt_option_idx UNIQUE (question_id, option_index)
);
CREATE INDEX idx_apt_options_q ON aptitude_options(question_id);

CREATE TABLE aptitude_test_questions (
    test_id        VARCHAR(120) NOT NULL REFERENCES aptitude_tests(id) ON DELETE CASCADE,
    question_id    VARCHAR(120) NOT NULL REFERENCES aptitude_questions(id) ON DELETE CASCADE,
    question_order INTEGER NOT NULL,
    PRIMARY KEY (test_id, question_id)
);

CREATE TABLE aptitude_attempts (
    id                 UUID PRIMARY KEY,
    user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    test_id            VARCHAR(120) NOT NULL REFERENCES aptitude_tests(id),
    status             VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS',
    started_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at         TIMESTAMPTZ NOT NULL,
    submitted_at       TIMESTAMPTZ,
    time_taken_seconds INTEGER NOT NULL DEFAULT 0,
    version            BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT chk_apt_attempt_status CHECK (status IN ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED'))
);
CREATE INDEX idx_apt_attempts_user ON aptitude_attempts(user_id, started_at DESC);
CREATE INDEX idx_apt_attempts_user_test ON aptitude_attempts(user_id, test_id, status);

CREATE TABLE aptitude_attempt_answers (
    id                 UUID PRIMARY KEY,
    attempt_id         UUID NOT NULL REFERENCES aptitude_attempts(id) ON DELETE CASCADE,
    question_id        VARCHAR(120) NOT NULL REFERENCES aptitude_questions(id),
    selected_index     INTEGER,
    marked_for_review  BOOLEAN NOT NULL DEFAULT FALSE,
    is_correct         BOOLEAN,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_attempt_question UNIQUE (attempt_id, question_id)
);
CREATE INDEX idx_apt_answers_attempt ON aptitude_attempt_answers(attempt_id);

CREATE TABLE aptitude_results (
    id                   UUID PRIMARY KEY,
    attempt_id           UUID NOT NULL UNIQUE REFERENCES aptitude_attempts(id) ON DELETE CASCADE,
    user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    test_id              VARCHAR(120) NOT NULL REFERENCES aptitude_tests(id),
    total_questions      INTEGER NOT NULL,
    attempted            INTEGER NOT NULL,
    correct              INTEGER NOT NULL,
    incorrect            INTEGER NOT NULL,
    unanswered           INTEGER NOT NULL,
    score                NUMERIC(8,2) NOT NULL,
    max_score            NUMERIC(8,2) NOT NULL,
    accuracy_percent     INTEGER NOT NULL,
    time_taken_seconds   INTEGER NOT NULL,
    topic_breakdown_json TEXT NOT NULL DEFAULT '[]',
    completed_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_apt_results_user ON aptitude_results(user_id, completed_at DESC);

-- ----------------------- CORE SUBJECTS & LEARNING HUB -----------------------
CREATE TABLE subjects (
    id          VARCHAR(60) PRIMARY KEY,
    name        VARCHAR(150) NOT NULL,
    short_name  VARCHAR(60) NOT NULL,
    tagline     VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    icon        VARCHAR(60),
    is_free     BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr   INTEGER NOT NULL DEFAULT 0,
    sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE subject_topics (
    id                   VARCHAR(120) PRIMARY KEY,
    subject_id           VARCHAR(60) NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title                VARCHAR(200) NOT NULL,
    summary              TEXT NOT NULL,
    read_minutes         INTEGER NOT NULL DEFAULT 10,
    difficulty           VARCHAR(20) NOT NULL DEFAULT 'Medium',
    is_free              BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr            INTEGER NOT NULL DEFAULT 0,
    theory_sections_json TEXT NOT NULL DEFAULT '[]',
    interview_qas_json   TEXT NOT NULL DEFAULT '[]',
    sort_order           INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_subject_topics_sub ON subject_topics(subject_id);

CREATE TABLE subject_questions (
    id            VARCHAR(120) PRIMARY KEY,
    topic_id      VARCHAR(120) NOT NULL REFERENCES subject_topics(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    options_json  TEXT NOT NULL,
    correct_index INTEGER NOT NULL,
    explanation   TEXT NOT NULL,
    difficulty    VARCHAR(20) NOT NULL DEFAULT 'Medium'
);

CREATE TABLE learning_courses (
    id              VARCHAR(100) PRIMARY KEY,
    title           VARCHAR(200) NOT NULL,
    subtitle        VARCHAR(300) NOT NULL,
    category        VARCHAR(80) NOT NULL,
    level           VARCHAR(40) NOT NULL,
    estimated_hours INTEGER NOT NULL DEFAULT 6,
    is_free         BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr       INTEGER NOT NULL DEFAULT 0,
    sort_order      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE learning_modules (
    id         VARCHAR(120) PRIMARY KEY,
    course_id  VARCHAR(100) NOT NULL REFERENCES learning_courses(id) ON DELETE CASCADE,
    title      VARCHAR(200) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE learning_lessons (
    id                    VARCHAR(120) PRIMARY KEY,
    course_id             VARCHAR(100) NOT NULL REFERENCES learning_courses(id) ON DELETE CASCADE,
    module_id             VARCHAR(120) NOT NULL REFERENCES learning_modules(id) ON DELETE CASCADE,
    title                 VARCHAR(200) NOT NULL,
    summary               TEXT NOT NULL,
    read_minutes          INTEGER NOT NULL DEFAULT 12,
    difficulty            VARCHAR(20) NOT NULL DEFAULT 'Medium',
    is_free               BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr             INTEGER NOT NULL DEFAULT 0,
    sections_json         TEXT NOT NULL DEFAULT '[]',
    key_takeaways_json    TEXT NOT NULL DEFAULT '[]',
    related_practice_json TEXT NOT NULL DEFAULT '[]',
    sort_order            INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_learning_lessons_course ON learning_lessons(course_id);

CREATE TABLE learning_resources (
    id            UUID PRIMARY KEY,
    lesson_id     VARCHAR(120) NOT NULL REFERENCES learning_lessons(id) ON DELETE CASCADE,
    title         VARCHAR(200) NOT NULL,
    resource_type VARCHAR(40) NOT NULL,
    storage_key   VARCHAR(300),
    external_url  VARCHAR(500)
);

CREATE TABLE lesson_progress (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_kind    VARCHAR(30) NOT NULL, -- LESSON | CORE_TOPIC
    item_id      VARCHAR(120) NOT NULL,
    completed    BOOLEAN NOT NULL DEFAULT TRUE,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_lesson_progress UNIQUE (user_id, item_kind, item_id)
);
CREATE INDEX idx_lesson_progress_user ON lesson_progress(user_id, item_kind);

-- ------------------------- COLLEGE PREPARATION ------------------------------
CREATE TABLE colleges (
    id             VARCHAR(60) PRIMARY KEY,
    name           VARCHAR(120) NOT NULL,
    full_name      VARCHAR(200) NOT NULL,
    duration_years INTEGER NOT NULL DEFAULT 4
);

CREATE TABLE college_preparation_tracks (
    id         VARCHAR(100) PRIMARY KEY,
    college_id VARCHAR(60) NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
    name       VARCHAR(150) NOT NULL,
    short_name VARCHAR(60) NOT NULL,
    is_free    BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE college_preparation_modules (
    id                   VARCHAR(120) PRIMARY KEY,
    track_id             VARCHAR(100) NOT NULL REFERENCES college_preparation_tracks(id) ON DELETE CASCADE,
    semester_number      INTEGER NOT NULL,
    subject_code         VARCHAR(40) NOT NULL,
    subject_name         VARCHAR(160) NOT NULL,
    unit_number          INTEGER NOT NULL,
    title                VARCHAR(200) NOT NULL,
    syllabus_topics_json TEXT NOT NULL DEFAULT '[]',
    notes_json           TEXT NOT NULL DEFAULT '[]',
    practicals_json      TEXT NOT NULL DEFAULT '[]',
    viva_questions_json  TEXT NOT NULL DEFAULT '[]',
    pyq_json             TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX idx_college_modules_track ON college_preparation_modules(track_id);

CREATE TABLE college_questions (
    id            VARCHAR(120) PRIMARY KEY,
    module_id     VARCHAR(120) NOT NULL REFERENCES college_preparation_modules(id) ON DELETE CASCADE,
    question_kind VARCHAR(30) NOT NULL, -- IMPORTANT | MCQ
    question_text TEXT NOT NULL,
    marks         INTEGER DEFAULT 5,
    frequency     VARCHAR(20) DEFAULT 'High',
    model_answer  TEXT,
    options_json  TEXT,
    correct_index INTEGER
);

CREATE TABLE college_progress (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module_id    VARCHAR(120) NOT NULL REFERENCES college_preparation_modules(id) ON DELETE CASCADE,
    completed    BOOLEAN NOT NULL DEFAULT TRUE,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_college_progress UNIQUE (user_id, module_id)
);

-- ------------------------------ DSA PRACTICE --------------------------------
CREATE TABLE dsa_topics (
    id   VARCHAR(80) PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE
);

CREATE TABLE dsa_problems (
    id                   VARCHAR(80) PRIMARY KEY,
    problem_number       INTEGER NOT NULL UNIQUE,
    title                VARCHAR(200) NOT NULL,
    slug                 VARCHAR(150) NOT NULL UNIQUE,
    difficulty           VARCHAR(20) NOT NULL,
    topics_json          TEXT NOT NULL DEFAULT '[]',
    companies_json       TEXT NOT NULL DEFAULT '[]',
    acceptance_rate      NUMERIC(5,2) NOT NULL DEFAULT 50.00,
    time_complexity_hint VARCHAR(80),
    space_complexity_hint VARCHAR(80),
    description          TEXT NOT NULL,
    constraints_json     TEXT NOT NULL DEFAULT '[]',
    examples_json        TEXT NOT NULL DEFAULT '[]',
    hints_json           TEXT NOT NULL DEFAULT '[]',
    starter_code_json    TEXT NOT NULL DEFAULT '{}',
    approach_summary     TEXT,
    is_free              BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr            INTEGER NOT NULL DEFAULT 0,
    active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE dsa_test_cases (
    id              VARCHAR(120) PRIMARY KEY,
    problem_id      VARCHAR(80) NOT NULL REFERENCES dsa_problems(id) ON DELETE CASCADE,
    input_data      TEXT NOT NULL,
    expected_output TEXT NOT NULL,
    explanation     TEXT,
    is_hidden       BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_dsa_tc_problem ON dsa_test_cases(problem_id, is_hidden);

CREATE TABLE dsa_submissions (
    id               UUID PRIMARY KEY,
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id       VARCHAR(80) NOT NULL REFERENCES dsa_problems(id),
    mode             VARCHAR(20) NOT NULL, -- RUN | SUBMIT
    language         VARCHAR(30) NOT NULL,
    source_code      TEXT NOT NULL,
    status           VARCHAR(40) NOT NULL,
    runtime_ms       INTEGER NOT NULL DEFAULT 0,
    memory_mb        NUMERIC(8,2) NOT NULL DEFAULT 0.00,
    passed_cases     INTEGER NOT NULL DEFAULT 0,
    total_cases      INTEGER NOT NULL DEFAULT 0,
    compiler_output  TEXT,
    execution_engine VARCHAR(60) NOT NULL DEFAULT 'JUDGE0',
    submitted_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_dsa_sub_user_prob ON dsa_submissions(user_id, problem_id, submitted_at DESC);

CREATE TABLE dsa_submission_results (
    id              UUID PRIMARY KEY,
    submission_id   UUID NOT NULL REFERENCES dsa_submissions(id) ON DELETE CASCADE,
    test_case_id    VARCHAR(120) NOT NULL REFERENCES dsa_test_cases(id),
    is_hidden       BOOLEAN NOT NULL DEFAULT FALSE,
    passed          BOOLEAN NOT NULL,
    actual_output   TEXT,
    runtime_ms      INTEGER NOT NULL DEFAULT 0,
    status_label    VARCHAR(60) NOT NULL
);
CREATE INDEX idx_dsa_sub_res_sub ON dsa_submission_results(submission_id);

CREATE TABLE dsa_user_progress (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id          VARCHAR(80) NOT NULL REFERENCES dsa_problems(id),
    status              VARCHAR(30) NOT NULL, -- ATTEMPTED | SOLVED
    attempts_count      INTEGER NOT NULL DEFAULT 1,
    best_runtime_ms     INTEGER,
    preferred_language  VARCHAR(30),
    solved_at           TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_dsa_user_prob UNIQUE (user_id, problem_id)
);

CREATE TABLE dsa_code_snapshots (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id  VARCHAR(80) NOT NULL REFERENCES dsa_problems(id),
    language    VARCHAR(30) NOT NULL,
    source_code TEXT NOT NULL,
    saved_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_dsa_snap_user_prob ON dsa_code_snapshots(user_id, problem_id, saved_at DESC);

-- --------------------------- SYSTEM DESIGN (LLD & HLD) ----------------------
CREATE TABLE system_design_categories (
    id          VARCHAR(20) PRIMARY KEY, -- LLD | HLD
    name        VARCHAR(120) NOT NULL,
    description TEXT NOT NULL
);

CREATE TABLE system_design_topics (
    id                     VARCHAR(120) PRIMARY KEY,
    category_id            VARCHAR(20) NOT NULL REFERENCES system_design_categories(id),
    title                  VARCHAR(200) NOT NULL,
    short_description      TEXT NOT NULL,
    difficulty             VARCHAR(20) NOT NULL,
    read_minutes           INTEGER NOT NULL DEFAULT 15,
    tags_json              TEXT NOT NULL DEFAULT '[]',
    concept_json           TEXT NOT NULL DEFAULT '{}',
    diagram_json           TEXT NOT NULL DEFAULT '{}',
    interview_qas_json     TEXT NOT NULL DEFAULT '[]',
    how_to_explain_json    TEXT NOT NULL DEFAULT '[]',
    red_flags_json         TEXT NOT NULL DEFAULT '[]',
    is_free                BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr              INTEGER NOT NULL DEFAULT 0,
    sort_order             INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sd_topics_cat ON system_design_topics(category_id);

CREATE TABLE system_design_problems (
    id                VARCHAR(120) PRIMARY KEY,
    category_id       VARCHAR(20) NOT NULL REFERENCES system_design_categories(id),
    title             VARCHAR(200) NOT NULL,
    subtitle          VARCHAR(300) NOT NULL,
    difficulty        VARCHAR(20) NOT NULL,
    estimated_minutes INTEGER NOT NULL DEFAULT 45,
    tags_json         TEXT NOT NULL DEFAULT '[]',
    problem_statement TEXT NOT NULL,
    details_json      TEXT NOT NULL DEFAULT '{}',
    is_free           BOOLEAN NOT NULL DEFAULT TRUE,
    price_inr         INTEGER NOT NULL DEFAULT 0,
    sort_order        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sd_problems_cat ON system_design_problems(category_id);

CREATE TABLE system_design_submissions (
    id             UUID PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id     VARCHAR(120) NOT NULL REFERENCES system_design_problems(id),
    design_notes   TEXT NOT NULL,
    diagram_json   TEXT,
    submitted_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_sd_sub_user ON system_design_submissions(user_id, problem_id);

CREATE TABLE system_design_progress (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id      VARCHAR(120) NOT NULL,
    category_id  VARCHAR(20) NOT NULL,
    completed    BOOLEAN NOT NULL DEFAULT TRUE,
    notes        TEXT,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_sd_progress UNIQUE (user_id, item_id)
);

-- ------------------------- AI MOCK INTERVIEWS & AVATAR ----------------------
CREATE TABLE interviews (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_title          VARCHAR(100) NOT NULL,
    experience_band     VARCHAR(40) NOT NULL,
    interview_type      VARCHAR(50) NOT NULL,
    difficulty          VARCHAR(20) NOT NULL,
    current_difficulty  VARCHAR(20) NOT NULL,
    programming_language VARCHAR(30) NOT NULL DEFAULT 'Java',
    duration_minutes    INTEGER NOT NULL DEFAULT 45,
    avatar_gender       VARCHAR(20) NOT NULL DEFAULT 'female',
    interviewer_name    VARCHAR(100) NOT NULL DEFAULT 'Ananya Verma',
    topics_json         TEXT NOT NULL DEFAULT '[]',
    problem_id          VARCHAR(80),
    current_stage       VARCHAR(60) NOT NULL DEFAULT 'WELCOME',
    status              VARCHAR(30) NOT NULL DEFAULT 'CREATED',
    started_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at        TIMESTAMPTZ,
    version             BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT chk_interview_status CHECK (status IN ('CREATED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'CANCELLED'))
);
CREATE INDEX idx_interviews_user ON interviews(user_id, started_at DESC);

CREATE TABLE interview_sessions (
    id                       UUID PRIMARY KEY,
    interview_id             UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    user_id                  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    avatar_provider          VARCHAR(50) NOT NULL DEFAULT 'demo_fallback',
    provider_conversation_id VARCHAR(160),
    conversation_url         VARCHAR(500),
    avatar_replica_id        VARCHAR(120),
    avatar_persona_id        VARCHAR(120),
    status                   VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
    created_at               TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at                 TIMESTAMPTZ
);
CREATE INDEX idx_int_sessions_interview ON interview_sessions(interview_id, status);

CREATE TABLE interview_turns (
    id                       UUID PRIMARY KEY,
    interview_id             UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    turn_number              INTEGER NOT NULL,
    idempotency_key          VARCHAR(160) UNIQUE,
    candidate_message        TEXT,
    interviewer_spoken_text  TEXT NOT NULL,
    intent                   VARCHAR(60) NOT NULL,
    emotion                  VARCHAR(40) NOT NULL,
    expression               VARCHAR(50) NOT NULL,
    interview_stage          VARCHAR(60) NOT NULL,
    follow_up_reason         VARCHAR(300),
    expected_response_type   VARCHAR(60),
    evaluation_metadata_json TEXT,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_int_turns_interview ON interview_turns(interview_id, turn_number);

CREATE TABLE interview_messages (
    id            UUID PRIMARY KEY,
    interview_id  UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    sender        VARCHAR(20) NOT NULL, -- AI | CANDIDATE
    stage         VARCHAR(60) NOT NULL,
    content       TEXT NOT NULL,
    question_type VARCHAR(50),
    topic         VARCHAR(120),
    difficulty    VARCHAR(20),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_int_msgs_interview ON interview_messages(interview_id, created_at);

CREATE TABLE interview_stage_history (
    id            UUID PRIMARY KEY,
    interview_id  UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    from_stage    VARCHAR(60),
    to_stage      VARCHAR(60) NOT NULL,
    transitioned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE interview_code_snapshots (
    id               UUID PRIMARY KEY,
    interview_id     UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    language         VARCHAR(30) NOT NULL,
    source_code      TEXT NOT NULL,
    action           VARCHAR(30) NOT NULL, -- SNAPSHOT | RUN | SUBMIT
    execution_status VARCHAR(40),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE interview_events (
    id               UUID PRIMARY KEY,
    interview_id     UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    session_id       UUID REFERENCES interview_sessions(id) ON DELETE SET NULL,
    event_source     VARCHAR(40) NOT NULL,
    event_type       VARCHAR(80) NOT NULL,
    payload_json     TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_int_events_interview ON interview_events(interview_id, created_at);

CREATE TABLE interview_reports (
    id                          UUID PRIMARY KEY,
    interview_id                UUID NOT NULL UNIQUE REFERENCES interviews(id) ON DELETE CASCADE,
    user_id                     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    duration_spent_minutes      INTEGER NOT NULL DEFAULT 1,
    overall_score               INTEGER NOT NULL,
    technical_knowledge         INTEGER NOT NULL,
    problem_solving             INTEGER NOT NULL,
    coding_quality              INTEGER NOT NULL,
    communication               INTEGER NOT NULL,
    conceptual_clarity          INTEGER NOT NULL DEFAULT 0,
    complexity_analysis         INTEGER NOT NULL DEFAULT 0,
    practical_experience        INTEGER NOT NULL DEFAULT 0,
    system_design_understanding INTEGER NOT NULL DEFAULT 0,
    verdict                     VARCHAR(50) NOT NULL,
    overall_confidence          VARCHAR(40) NOT NULL,
    engine_mode                 VARCHAR(50) NOT NULL,
    transcript_count            INTEGER NOT NULL DEFAULT 0,
    code_submitted              BOOLEAN NOT NULL DEFAULT FALSE,
    strengths_json              TEXT NOT NULL DEFAULT '[]',
    weaknesses_json             TEXT NOT NULL DEFAULT '[]',
    improvements_json           TEXT NOT NULL DEFAULT '[]',
    observed_evidence_json      TEXT NOT NULL DEFAULT '[]',
    dimension_scores_json       TEXT NOT NULL DEFAULT '[]',
    ai_assessment_summary       TEXT NOT NULL,
    completed_at                TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_int_reports_user ON interview_reports(user_id, completed_at DESC);

CREATE TABLE interview_evaluations (
    id             UUID PRIMARY KEY,
    report_id      UUID NOT NULL REFERENCES interview_reports(id) ON DELETE CASCADE,
    dimension_key  VARCHAR(60) NOT NULL,
    dimension_label VARCHAR(100) NOT NULL,
    score          INTEGER,
    confidence     VARCHAR(40) NOT NULL,
    evidence_note  TEXT NOT NULL
);

-- --------------- BOOKMARKS, ACTIVITY, NOTIFICATIONS & ADMIN -----------------
CREATE TABLE bookmarks (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_key   VARCHAR(160) NOT NULL,
    module     VARCHAR(60) NOT NULL,
    title      VARCHAR(220) NOT NULL,
    subtitle   VARCHAR(300),
    href       VARCHAR(300) NOT NULL,
    saved_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_bookmark UNIQUE (user_id, item_key)
);
CREATE INDEX idx_bookmarks_user ON bookmarks(user_id, saved_at DESC);

CREATE TABLE user_activity (
    id            UUID PRIMARY KEY,
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_type VARCHAR(40) NOT NULL,
    title         VARCHAR(220) NOT NULL,
    subtitle      VARCHAR(300),
    metric        VARCHAR(80),
    duration_sec  INTEGER NOT NULL DEFAULT 0,
    href          VARCHAR(300),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_user_activity_user_time ON user_activity(user_id, created_at DESC);

CREATE TABLE notifications (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category   VARCHAR(30) NOT NULL,
    title      VARCHAR(200) NOT NULL,
    message    TEXT NOT NULL,
    href       VARCHAR(300),
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

CREATE TABLE audit_logs (
    id            UUID PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action        VARCHAR(100) NOT NULL,
    target_type   VARCHAR(60) NOT NULL,
    target_id     VARCHAR(160),
    ip_address    VARCHAR(64),
    correlation_id VARCHAR(80),
    details_json  TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_audit_logs_time ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_user_id);

CREATE TABLE content_import_jobs (
    id            UUID PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    domain        VARCHAR(60) NOT NULL,
    status        VARCHAR(30) NOT NULL,
    items_imported INTEGER NOT NULL DEFAULT 0,
    summary       TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE system_configuration (
    config_key   VARCHAR(100) PRIMARY KEY,
    config_value TEXT NOT NULL,
    updated_by   UUID REFERENCES users(id),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
