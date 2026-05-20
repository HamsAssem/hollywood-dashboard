-- =========================================================================
-- BB Chat Agent — 003 Conversations + Messages
-- =========================================================================
-- One conversation per customer-per-channel thread.
-- Every inbound + outbound message stored in chat.messages.
-- Supabase realtime subscribes to chat.messages for the Inbox UI.
-- =========================================================================

CREATE TABLE IF NOT EXISTS chat.conversations (
  id                   uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id          uuid NOT NULL REFERENCES chat.customer_profiles(id) ON DELETE CASCADE,
  channel              text NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'messenger', 'email', 'web')),
  channel_thread_id    text,                             -- WA chat ID / IG conversation ID / etc
  status               text NOT NULL CHECK (status IN ('active', 'idle', 'escalated', 'resolved', 'archived')) DEFAULT 'active',
  summary              text,                             -- rolling summary, regenerated every ~10 turns
  summary_updated_at   timestamptz,
  summary_turn_count   int NOT NULL DEFAULT 0,           -- how many turns were in the last summary
  last_message_at      timestamptz NOT NULL DEFAULT now(),
  last_customer_at     timestamptz,                      -- for sorting the inbox by who's waiting
  last_read_at         timestamptz,                      -- when crew last opened the chat (for unread tracking)
  assigned_staff_id    uuid,                             -- null = agent-owned. Set when a human takes over.
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, channel, channel_thread_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_customer ON chat.conversations (customer_id);
CREATE INDEX IF NOT EXISTS idx_conv_status ON chat.conversations (status);
CREATE INDEX IF NOT EXISTS idx_conv_last_message ON chat.conversations (last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conv_channel_thread ON chat.conversations (channel, channel_thread_id);

DROP TRIGGER IF EXISTS trg_conv_updated_at ON chat.conversations;
CREATE TRIGGER trg_conv_updated_at
  BEFORE UPDATE ON chat.conversations
  FOR EACH ROW
  EXECUTE FUNCTION chat.set_updated_at();

ALTER TABLE chat.conversations ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE chat.conversations IS
  'One row per customer-channel thread. Holds rolling summary + state.';

-- =========================================================================
-- Messages
-- =========================================================================

CREATE TABLE IF NOT EXISTS chat.messages (
  id                   uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id      uuid NOT NULL REFERENCES chat.conversations(id) ON DELETE CASCADE,
  customer_id          uuid NOT NULL REFERENCES chat.customer_profiles(id) ON DELETE CASCADE,
  role                 text NOT NULL CHECK (role IN ('customer', 'agent', 'staff', 'system')),
  content              text,                             -- text body; nullable if media-only
  media_urls           text[] NOT NULL DEFAULT '{}',     -- WA/IG image or audio URLs
  media_analysis       jsonb,                            -- vision output: { description, detected_product_sku, confidence }
  intent               text,                             -- classifier output: greeting | product_q | price_q | order_placement | order_tracking | complaint | return | other
  sentiment            text CHECK (sentiment IN ('positive', 'neutral', 'negative', 'angry')),
  confidence           text CHECK (confidence IN ('high', 'medium', 'low')),
  model                text,                             -- 'haiku-4-5' | 'opus-4-6' | 'none'
  tool_calls           jsonb,                            -- [{ tool, args, result_summary }]
  tokens_in            int,
  tokens_out           int,
  cost_usd             numeric(10,6),
  latency_ms           int,
  -- Review-queue fields:
  requires_review      boolean NOT NULL DEFAULT false,
  review_reason        text,                             -- why it was flagged
  reviewed_by_staff    uuid,                             -- staff user id who approved/edited
  reviewed_at          timestamptz,
  staff_edit_original  text,                             -- original agent draft if staff edited it
  staff_edit_distance  numeric(4,3),                     -- 0.0 = no edit, 1.0 = full rewrite
  was_sent             boolean NOT NULL DEFAULT false,
  sent_at              timestamptz,
  external_message_id  text,                             -- WA/IG message id returned by channel API
  error                text,                             -- populated if send failed
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_msg_conversation ON chat.messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_msg_customer ON chat.messages (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_msg_review_queue
  ON chat.messages (created_at DESC)
  WHERE requires_review = true AND reviewed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_msg_role ON chat.messages (role);
CREATE INDEX IF NOT EXISTS idx_msg_intent ON chat.messages (intent);

ALTER TABLE chat.messages ENABLE ROW LEVEL SECURITY;

-- Enable realtime replication for the Inbox UI
-- (Supabase realtime requires the table to be in the publication)
ALTER PUBLICATION supabase_realtime ADD TABLE chat.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE chat.conversations;

COMMENT ON TABLE chat.messages IS
  'Every inbound and outbound message. Realtime-replicated for Inbox UI. Review queue = where requires_review = true AND reviewed_at IS NULL.';

-- =========================================================================
-- Keep conversation.last_message_at in sync when a new message arrives
-- =========================================================================

CREATE OR REPLACE FUNCTION chat.touch_conversation_on_message()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE chat.conversations
  SET
    last_message_at = NEW.created_at,
    last_customer_at = CASE WHEN NEW.role = 'customer' THEN NEW.created_at ELSE last_customer_at END,
    updated_at = now()
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_conversation ON chat.messages;
CREATE TRIGGER trg_touch_conversation
  AFTER INSERT ON chat.messages
  FOR EACH ROW
  EXECUTE FUNCTION chat.touch_conversation_on_message();
