-- Forward-only migration V12: Persistent AI Assistant conversations & Personalized AI Career Roadmaps
-- Preserves all existing tables, user data, entitlements, learning progress, and resumes.

CREATE TABLE IF NOT EXISTS ai_assistant_conversations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    module_context VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
    page_route VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_conv_user_updated
    ON ai_assistant_conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_assistant_messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES ai_assistant_conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(24) NOT NULL, -- USER | ASSISTANT
    mode VARCHAR(32) NOT NULL DEFAULT 'CHAT', -- CHAT | HINT | APPROACH | FULL_SOLUTION | DEBUG | RESUME | ROADMAP
    content_markdown TEXT NOT NULL,
    structured_json TEXT,
    live_ai_used BOOLEAN NOT NULL DEFAULT FALSE,
    provider_status VARCHAR(64) NOT NULL DEFAULT 'OFFLINE_GROUNDED',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_msg_conv_created
    ON ai_assistant_messages (conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS user_personalized_roadmaps (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    profile_type VARCHAR(64) NOT NULL,
    experience_level VARCHAR(64),
    target_role VARCHAR(160) NOT NULL,
    primary_language VARCHAR(64) NOT NULL DEFAULT 'Java',
    summary TEXT NOT NULL,
    roadmap_json TEXT NOT NULL,
    completed_stage_ids_json TEXT NOT NULL DEFAULT '[]',
    generation_source VARCHAR(64) NOT NULL DEFAULT 'STRUCTURED_PROFILE_ENGINE',
    live_ai_used BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_pers_roadmap_user
    ON user_personalized_roadmaps (user_id);
