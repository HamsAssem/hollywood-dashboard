-- Settings table for global app configuration (e.g. chatbot on/off)
-- Run this in your Supabase SQL Editor using the `chat` schema

CREATE TABLE IF NOT EXISTS chat.settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Default: chatbot is OFF
INSERT INTO chat.settings (key, value)
VALUES ('chatbot_enabled', 'false')
ON CONFLICT (key) DO NOTHING;

-- Allow service_role full access
ALTER TABLE chat.settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_settings" ON chat.settings
  FOR ALL USING (true) WITH CHECK (true);
