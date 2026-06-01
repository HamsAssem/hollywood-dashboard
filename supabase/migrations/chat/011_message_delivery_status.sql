-- =========================================================================
-- 011 — WhatsApp delivery receipts on chat.messages
-- Adds sent/delivered/read tracking so the inbox can render ✓ / ✓✓ / blue ✓✓.
-- =========================================================================

ALTER TABLE chat.messages
  ADD COLUMN IF NOT EXISTS delivery_status text
    CHECK (delivery_status IN ('sent', 'delivered', 'read', 'failed')),
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS read_at      timestamptz;

-- Fast lookup when a Meta status webhook arrives keyed by external_message_id
CREATE INDEX IF NOT EXISTS idx_msg_external_id
  ON chat.messages (external_message_id)
  WHERE external_message_id IS NOT NULL;
