-- =========================================================================
-- BB Chat Agent — 008 Bot Paused Toggle
-- =========================================================================
-- Adds bot_paused flag to conversations so CS staff can pause all
-- automations (chatbot, stage router, order confirmation) per conversation.
-- When true, the webhook skips automated replies — only human staff can respond.
-- =========================================================================

ALTER TABLE chat.conversations
  ADD COLUMN IF NOT EXISTS bot_paused boolean NOT NULL DEFAULT false;

GRANT ALL ON ALL TABLES IN SCHEMA chat TO service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA chat TO anon;
