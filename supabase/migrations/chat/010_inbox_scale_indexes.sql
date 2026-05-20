-- =========================================================================
-- BB Chat — 010 Inbox Scale Indexes
-- =========================================================================
-- Composite indexes to support 20K+ conversations without full table scans.
-- Run in Supabase SQL Editor.
-- =========================================================================

-- Fast conversation list queries filtered by channel + sorted by time
CREATE INDEX IF NOT EXISTS idx_conv_channel_time
  ON chat.conversations (wa_channel_id, last_message_at DESC);

-- Fast conversation list filtered by status + sorted by time
CREATE INDEX IF NOT EXISTS idx_conv_status_time
  ON chat.conversations (status, last_message_at DESC);

-- Fast review queue: messages needing review, newest first
CREATE INDEX IF NOT EXISTS idx_msg_review_pending
  ON chat.messages (conversation_id, created_at DESC)
  WHERE requires_review = true AND reviewed_at IS NULL;

-- Fast message loading: last N messages per conversation (covers the main query)
CREATE INDEX IF NOT EXISTS idx_msg_conv_created_desc
  ON chat.messages (conversation_id, created_at DESC)
  WHERE deleted_at IS NULL;

-- Partial index on active/idle conversations (most common filter)
CREATE INDEX IF NOT EXISTS idx_conv_active_idle
  ON chat.conversations (last_message_at DESC)
  WHERE status IN ('active', 'idle');
