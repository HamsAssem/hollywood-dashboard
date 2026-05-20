-- Run this in Supabase SQL Editor to create the campaigns table
-- Schema: public

CREATE TABLE IF NOT EXISTS public.campaigns (
  id            uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name          text NOT NULL,
  status        text NOT NULL DEFAULT 'draft',
  message_type  text NOT NULL CHECK (message_type IN ('template', 'custom')),
  template_name text,
  template_language text DEFAULT 'en',
  template_components jsonb,
  custom_message text,
  recipients    jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_recipients integer NOT NULL DEFAULT 0,
  sent_count    integer NOT NULL DEFAULT 0,
  failed_count  integer NOT NULL DEFAULT 0,
  send_errors   jsonb,
  scheduled_at  timestamptz,
  started_at    timestamptz,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Index for listing campaigns ordered by date
CREATE INDEX IF NOT EXISTS idx_campaigns_created_at ON public.campaigns (created_at DESC);

-- Index for filtering by status
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON public.campaigns (status);

-- Enable realtime for the campaigns table
ALTER PUBLICATION supabase_realtime ADD TABLE public.campaigns;

-- Grant access (adjust if using RLS)
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

-- Allow all operations for authenticated and anon users (service role bypasses RLS)
CREATE POLICY "Allow all for service role" ON public.campaigns
  FOR ALL
  USING (true)
  WITH CHECK (true);
