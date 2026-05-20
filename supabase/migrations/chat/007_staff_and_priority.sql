-- =========================================================================
-- BB Chat Agent — 007 Staff Identity & Customer Priority
-- =========================================================================
-- Adds:
--   1. priority column on conversations (urgent/active/new/idle/vip)
--   2. staff_name columns on messages (denormalised for fast display)
--   3. Index on conversations.priority for sorting
-- Safe to run multiple times (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
-- =========================================================================

-- 1. Customer priority on conversations
ALTER TABLE chat.conversations
  ADD COLUMN IF NOT EXISTS priority text
    NOT NULL DEFAULT 'active'
    CHECK (priority IN ('urgent', 'active', 'new', 'idle', 'vip'));

CREATE INDEX IF NOT EXISTS idx_conv_priority ON chat.conversations (priority);

-- 2. Staff name denormalised on messages (so we don't need a staff table join)
ALTER TABLE chat.messages
  ADD COLUMN IF NOT EXISTS staff_name text;

-- 3. Grant permissions (matching 007's pattern from earlier grants)
GRANT ALL ON ALL TABLES IN SCHEMA chat TO service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA chat TO anon;
