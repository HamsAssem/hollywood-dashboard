-- =========================================================================
-- BB Chat Agent — 010 WhatsApp Channels (multi-number support)
-- =========================================================================
-- Stores multiple WhatsApp phone numbers, potentially across different WABAs.
-- Each conversation is linked to the channel (phone number) it belongs to.
-- =========================================================================

CREATE TABLE IF NOT EXISTS chat.wa_channels (
  id                  uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  phone_number_id     text NOT NULL UNIQUE,          -- Meta phone number ID
  waba_id             text,                           -- WhatsApp Business Account ID
  access_token        text,                           -- Per-channel access token (if different from env default)
  display_name        text NOT NULL,                  -- e.g. "Beauty Bar Egypt", "Beauty Bar Storee"
  phone_number        text,                           -- display phone e.g. "+201064114932"
  is_default          boolean NOT NULL DEFAULT false,  -- the primary/fallback channel
  is_active           boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_wa_channels_updated_at ON chat.wa_channels;
CREATE TRIGGER trg_wa_channels_updated_at
  BEFORE UPDATE ON chat.wa_channels
  FOR EACH ROW
  EXECUTE FUNCTION chat.set_updated_at();

ALTER TABLE chat.wa_channels ENABLE ROW LEVEL SECURITY;

-- Add wa_channel_id to conversations
ALTER TABLE chat.conversations
  ADD COLUMN IF NOT EXISTS wa_channel_id uuid REFERENCES chat.wa_channels(id);

CREATE INDEX IF NOT EXISTS idx_conv_wa_channel ON chat.conversations (wa_channel_id);

-- Seed the existing/default channel from env (run this manually with your actual values)
-- INSERT INTO chat.wa_channels (phone_number_id, display_name, phone_number, is_default)
-- VALUES ('YOUR_PHONE_NUMBER_ID', 'Beauty Bar Egypt', '+20XXXXXXXXXX', true);
-- Then: UPDATE chat.conversations SET wa_channel_id = (SELECT id FROM chat.wa_channels WHERE is_default = true) WHERE wa_channel_id IS NULL;
