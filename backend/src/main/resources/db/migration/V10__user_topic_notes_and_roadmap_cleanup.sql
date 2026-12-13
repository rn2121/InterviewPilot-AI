-- ============================================================================
-- InterviewPilot AI — V10: Persisted Personal Topic Study Notes &
-- Non-Destructive College Preparation Roadmap Cleanup
-- ============================================================================
-- NOTE: Legacy standalone College Preparation tables (colleges,
-- college_preparation_tracks, college_preparation_modules, college_progress)
-- are intentionally retained without destructive DROP statements so existing
-- historical user records and Flyway V1-V9 history remain intact while the
-- retired feature is removed from the application layer.

CREATE TABLE IF NOT EXISTS user_topic_notes (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module_key      VARCHAR(40) NOT NULL,
    topic_key       VARCHAR(120) NOT NULL,
    topic_title     VARCHAR(200) NOT NULL,
    content         TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, module_key, topic_key)
);

CREATE INDEX IF NOT EXISTS idx_user_topic_notes_user_module
    ON user_topic_notes (user_id, module_key, updated_at DESC);

-- Clean up retired /college-prep links in seeded College Student roadmap stages
UPDATE roadmap_stages
SET platform_modules_json = '[{"label":"Core CS Subjects","href":"/core-subjects"},{"label":"Learning Hub","href":"/learning-hub"}]'
WHERE id = 'cs-s04';

UPDATE roadmap_stages
SET practice_tasks_json = '["Prepare 6 STAR behavioral stories (conflict, failure, ownership, teamwork)","Practice narrating time/space complexity before coding","Review core CS, aptitude, and company-style interview drills"]',
    platform_modules_json = '[{"label":"Core CS Subjects","href":"/core-subjects"},{"label":"DSA Practice","href":"/dsa"}]'
WHERE id = 'cs-s11';
