-- =========================================================================
-- BB Campaign Order Tracking — 012
-- =========================================================================
-- Adds order attribution fields to campaign_messages so we can see
-- which recipients placed orders directly in the tracking table.
-- =========================================================================

ALTER TABLE public.campaign_messages
  ADD COLUMN IF NOT EXISTS order_id       TEXT,
  ADD COLUMN IF NOT EXISTS order_name     TEXT,
  ADD COLUMN IF NOT EXISTS order_total    NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS ordered_at     TIMESTAMPTZ;
