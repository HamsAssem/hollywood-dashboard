-- =========================================================================
-- BB Chat Agent — 002 Customer Profiles
-- =========================================================================
-- Persistent customer identity. One row per unique phone number.
-- Lives forever across months/years. Loaded at turn 1 of every new chat.
-- =========================================================================

CREATE TABLE IF NOT EXISTS chat.customer_profiles (
  id                  uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  phone               text UNIQUE,                       -- primary identity, E.164 format (e.g. 201012345678)
  ig_handle           text UNIQUE,                       -- instagram handle if known
  messenger_psid      text UNIQUE,                       -- FB Messenger page-scoped ID
  email               text,
  name                text,
  preferred_language  text CHECK (preferred_language IN ('ar-eg', 'ar-ms', 'en')) DEFAULT 'ar-eg',
  preferred_payment   text CHECK (preferred_payment IN ('cod', 'instapay', 'card', 'wallet')),
  default_address     jsonb,                             -- { governorate, area, street, building, floor, landmark, notes }
  lifetime_orders     int NOT NULL DEFAULT 0,
  lifetime_value_egp  numeric(12,2) NOT NULL DEFAULT 0,
  tone_preference     text CHECK (tone_preference IN ('casual', 'formal', 'warm')) DEFAULT 'warm',
  tags                text[] NOT NULL DEFAULT '{}',      -- ['vip', 'repeat', 'complainer', 'wholesale', ...]
  notes               text,                              -- free-text staff notes about this customer
  first_contact_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at        timestamptz NOT NULL DEFAULT now(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Lookups by phone are the hottest path — every inbound message hits this
CREATE INDEX IF NOT EXISTS idx_cp_phone ON chat.customer_profiles (phone);
CREATE INDEX IF NOT EXISTS idx_cp_ig_handle ON chat.customer_profiles (ig_handle);
CREATE INDEX IF NOT EXISTS idx_cp_psid ON chat.customer_profiles (messenger_psid);
CREATE INDEX IF NOT EXISTS idx_cp_tags ON chat.customer_profiles USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_cp_last_seen ON chat.customer_profiles (last_seen_at DESC);

-- Auto-update updated_at on any change
CREATE OR REPLACE FUNCTION chat.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cp_updated_at ON chat.customer_profiles;
CREATE TRIGGER trg_cp_updated_at
  BEFORE UPDATE ON chat.customer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION chat.set_updated_at();

-- RLS — match project convention. Service role bypasses, anon has no access by default.
ALTER TABLE chat.customer_profiles ENABLE ROW LEVEL SECURITY;

-- No policies = no access via anon key. Only the service role (server-side agent) can read/write.
-- Dashboard UI will use the service role via API routes, not direct client access.

COMMENT ON TABLE chat.customer_profiles IS
  'Persistent customer identity keyed by phone number. Loaded at turn 1 of every conversation.';
