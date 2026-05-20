-- =========================================================================
-- BB Campaign Tracking — 011
-- =========================================================================
-- Tracks individual message delivery status per campaign recipient.
-- Enables funnel analytics: Sent → Delivered → Read → Clicked → Ordered
-- Run in Supabase SQL Editor (public schema).
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.campaign_messages (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  campaign_id   UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  phone         TEXT NOT NULL,
  customer_name TEXT,
  wa_message_id TEXT,                -- WhatsApp message ID from Meta response
  status        TEXT NOT NULL DEFAULT 'sent',  -- sent | delivered | read | failed
  clicked       BOOLEAN DEFAULT false,
  click_payload TEXT,                -- which button was clicked (e.g. "shop_now")
  delivered_at  TIMESTAMPTZ,
  read_at       TIMESTAMPTZ,
  clicked_at    TIMESTAMPTZ,
  failed_at     TIMESTAMPTZ,
  error_message TEXT,
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- Fast lookup by wa_message_id (webhook status updates)
CREATE INDEX IF NOT EXISTS idx_cm_wa_message_id
  ON public.campaign_messages (wa_message_id)
  WHERE wa_message_id IS NOT NULL;

-- Fast aggregation by campaign
CREATE INDEX IF NOT EXISTS idx_cm_campaign_id
  ON public.campaign_messages (campaign_id);

-- Match phone to campaign within time window (for order attribution)
CREATE INDEX IF NOT EXISTS idx_cm_phone_created
  ON public.campaign_messages (phone, created_at DESC);

-- =========================================================================
-- Add analytics columns to campaigns table for cached counts
-- =========================================================================
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS delivered_count  INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS read_count       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clicked_count    INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS orders_count     INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS revenue          NUMERIC(12,2) DEFAULT 0;
