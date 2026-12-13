-- =============================================================================
-- V6: Complete Low-Level Design (LLD) Learning, Interview Prep & Practice Platform
-- Strictly additive migration for LLD module (leaves HLD and all other modules intact).
-- Compatible with PostgreSQL 16 and H2 PostgreSQL compatibility mode.
-- =============================================================================

-- 1. Ensure all 14 Real-World LLD Design Examples exist in system_design_problems
--    so existing /api/v1/system-design/problems/{id}/submissions persists cleanly for every example.
INSERT INTO system_design_problems (
    id, category_id, title, subtitle, difficulty, estimated_minutes,
    tags_json, problem_statement, details_json, is_free, price_inr, sort_order
) VALUES
  (
    'lld-logging-framework', 'LLD', 'Design a Logging Framework',
    'Log levels, Chain of Responsibility appenders, async buffered sinks & thread-safe formatters',
    'Medium', 40,
    '["Chain of Responsibility","Singleton","Strategy","Observer","Concurrency"]',
    'Design an extensible, thread-safe logging framework (like Log4j/SLF4J) supporting configurable log levels (DEBUG, INFO, WARN, ERROR, FATAL), multiple output sinks (Console, File, Remote), custom formatters, and non-blocking async flushing.',
    '{"pillars":["Log Level Filtering","Appender Chain","Formatter Strategy","Thread Safety","Async Buffering"]}',
    TRUE, 0, 11
  ),
  (
    'lld-vending-machine', 'LLD', 'Design a Vending Machine',
    'Finite state machine (Idle -> HasMoney -> Dispensing), inventory slots & coin change dispenser',
    'Easy', 35,
    '["State Pattern","Strategy","Chain of Responsibility","OOP"]',
    'Design a Vending Machine supporting product selection, coin/note insertion, exact change calculation, refund cancellation, inventory replenishment, and strict state transition validation.',
    '{"pillars":["Finite State Machine","Inventory Management","Change Calculation","Invalid Transition Guards","Refund Rollback"]}',
    TRUE, 0, 12
  ),
  (
    'lld-bookmyshow-booking', 'LLD', 'Design a BookMyShow-style Booking System',
    'Multi-city cinemas, seat-tier pricing, distributed/in-process TTL seat locks & payment webhooks',
    'Hard', 50,
    '["State Pattern","Strategy","Observer","Concurrency","Locking"]',
    'Design an online event and movie ticket booking platform supporting multiple cities, venues, screens, show schedules, tiered seat layouts, concurrent TTL seat locking, atomic checkout confirmation, and seat release on timeout.',
    '{"pillars":["Catalog & Show Modeling","TTL Seat Locking","Double-Booking Prevention","Tiered Pricing Strategy","Booking State Transitions"]}',
    TRUE, 0, 13
  ),
  (
    'lld-ride-booking', 'LLD', 'Design a Ride Booking System (Uber / Ola LLD)',
    'Rider/driver state machines, pluggable matching & surge pricing strategies, trip lifecycle',
    'Hard', 50,
    '["State Pattern","Strategy","Observer","Factory","Concurrency"]',
    'Design the Low-Level object model for a ride-hailing platform managing riders, drivers, vehicle categories, location updates, pluggable driver-matching strategies, dynamic fare calculation, trip state transitions, and ratings.',
    '{"pillars":["Trip State Machine","Driver Matching Strategy","Dynamic Pricing Strategy","Location & Availability","Concurrent Offer Assignment"]}',
    TRUE, 0, 14
  );

-- 2. LLD Curriculum Modules (8 major learning topics)
CREATE TABLE lld_topics (
    id                VARCHAR(80) PRIMARY KEY,
    slug              VARCHAR(80) NOT NULL UNIQUE,
    module_number     INT NOT NULL,
    title             VARCHAR(180) NOT NULL,
    subtitle          VARCHAR(300) NOT NULL,
    description       TEXT NOT NULL,
    estimated_minutes INT NOT NULL DEFAULT 30,
    sort_order        INT NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. LLD Detailed Concept Lessons (each concept has its own dedicated explanation page)
CREATE TABLE lld_concepts (
    id                VARCHAR(100) PRIMARY KEY,
    topic_id          VARCHAR(80) NOT NULL REFERENCES lld_topics(id) ON DELETE CASCADE,
    slug              VARCHAR(100) NOT NULL UNIQUE,
    category_group    VARCHAR(80),
    title             VARCHAR(200) NOT NULL,
    difficulty        VARCHAR(20) NOT NULL DEFAULT 'Beginner',
    read_minutes      INT NOT NULL DEFAULT 10,
    sort_order        INT NOT NULL DEFAULT 0,
    summary           TEXT NOT NULL,
    content_json      TEXT NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_lld_concepts_topic ON lld_concepts(topic_id, sort_order);

-- 4. LLD Interview Preparation Question Bank (7 categories)
CREATE TABLE lld_interview_questions (
    id                      VARCHAR(100) PRIMARY KEY,
    category                VARCHAR(100) NOT NULL,
    topic_slug              VARCHAR(100) NOT NULL,
    difficulty              VARCHAR(20) NOT NULL DEFAULT 'Medium',
    question_title          VARCHAR(300) NOT NULL,
    what_interviewer_expects TEXT NOT NULL,
    detailed_explanation    TEXT NOT NULL,
    step_by_step_json       TEXT NOT NULL,
    interview_ready_answer  TEXT NOT NULL,
    practical_example       TEXT NOT NULL,
    diagram_mermaid         TEXT,
    follow_up_json          TEXT NOT NULL,
    common_mistakes_json    TEXT NOT NULL,
    sort_order              INT NOT NULL DEFAULT 0,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_lld_iq_category ON lld_interview_questions(category, sort_order);

-- 5. LLD Real-World Design Examples (14 complete 10-step walkthroughs)
CREATE TABLE lld_design_examples (
    id                      VARCHAR(100) PRIMARY KEY,
    problem_id              VARCHAR(80) NOT NULL REFERENCES system_design_problems(id) ON DELETE CASCADE,
    slug                    VARCHAR(100) NOT NULL UNIQUE,
    title                   VARCHAR(200) NOT NULL,
    subtitle                VARCHAR(300) NOT NULL,
    difficulty              VARCHAR(20) NOT NULL DEFAULT 'Medium',
    estimated_minutes       INT NOT NULL DEFAULT 45,
    concepts_covered_json   TEXT NOT NULL,
    walkthrough_json        TEXT NOT NULL,
    sort_order              INT NOT NULL DEFAULT 0,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 6. LLD Practice & Assessment Exercises
CREATE TABLE lld_practice_exercises (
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
    linked_problem_id     VARCHAR(80),
    sort_order            INT NOT NULL DEFAULT 0,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_lld_practice_type ON lld_practice_exercises(exercise_type, sort_order);

-- 7. User Progress: LLD Concepts
CREATE TABLE user_lld_concept_progress (
    id                    UUID PRIMARY KEY,
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    concept_id            VARCHAR(100) NOT NULL REFERENCES lld_concepts(id) ON DELETE CASCADE,
    completed             BOOLEAN NOT NULL DEFAULT FALSE,
    reading_progress_pct  INT NOT NULL DEFAULT 0,
    notes                 TEXT,
    completed_at          TIMESTAMPTZ,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_lld_concept UNIQUE (user_id, concept_id)
);
CREATE INDEX idx_user_lld_concept_user ON user_lld_concept_progress(user_id);

-- 8. User Progress: LLD Interview Questions
CREATE TABLE user_lld_question_progress (
    id                UUID PRIMARY KEY,
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id       VARCHAR(100) NOT NULL REFERENCES lld_interview_questions(id) ON DELETE CASCADE,
    practiced         BOOLEAN NOT NULL DEFAULT FALSE,
    confidence_level  VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    notes             TEXT,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_lld_question UNIQUE (user_id, question_id)
);
CREATE INDEX idx_user_lld_question_user ON user_lld_question_progress(user_id);

-- 9. User Progress: LLD Real-World Design Examples
CREATE TABLE user_lld_example_progress (
    id                UUID PRIMARY KEY,
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    example_id        VARCHAR(100) NOT NULL REFERENCES lld_design_examples(id) ON DELETE CASCADE,
    completed         BOOLEAN NOT NULL DEFAULT FALSE,
    current_step      INT NOT NULL DEFAULT 1,
    notes             TEXT,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_lld_example UNIQUE (user_id, example_id)
);
CREATE INDEX idx_user_lld_example_user ON user_lld_example_progress(user_id);

-- 10. User Attempts: LLD Practice & Assessment
CREATE TABLE user_lld_practice_attempts (
    id                    UUID PRIMARY KEY,
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id           VARCHAR(100) NOT NULL REFERENCES lld_practice_exercises(id) ON DELETE CASCADE,
    selected_option_index INT,
    submitted_text        TEXT,
    is_correct            BOOLEAN NOT NULL DEFAULT FALSE,
    score                 INT NOT NULL DEFAULT 0,
    max_score             INT NOT NULL DEFAULT 100,
    feedback_json         TEXT NOT NULL,
    attempted_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_user_lld_attempts_user ON user_lld_practice_attempts(user_id, attempted_at DESC);
