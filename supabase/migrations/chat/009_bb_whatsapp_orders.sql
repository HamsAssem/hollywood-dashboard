-- =========================================================================
-- BB Chat Agent — 009 bb_whatsapp_orders (public schema)
-- =========================================================================
-- Tracks Shopify orders flowing through the WhatsApp delivery scheduling
-- bot. n8n writes here via Supabase REST API (/rest/v1/bb_whatsapp_orders).
-- Must live in PUBLIC schema so the REST API exposes it automatically.
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.bb_whatsapp_orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id            text,                              -- Shopify numeric order ID
  order_name          text,                              -- e.g. "#1042"
  customer_phone      text,
  customer_name       text,
  conversation_id     text,                              -- refs chat.conversations.id
  status              text NOT NULL DEFAULT 'confirmed',  -- confirmed → date_selected → time_selected → completed → delivered/canceled/paid/fulfilled
  delivery_date       text,
  delivery_time       text,
  delivery_location   text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bwo_order_id ON public.bb_whatsapp_orders (order_id);
CREATE INDEX IF NOT EXISTS idx_bwo_conversation ON public.bb_whatsapp_orders (conversation_id);
CREATE INDEX IF NOT EXISTS idx_bwo_status ON public.bb_whatsapp_orders (status);
CREATE INDEX IF NOT EXISTS idx_bwo_created ON public.bb_whatsapp_orders (created_at DESC);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.bwo_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bwo_updated_at ON public.bb_whatsapp_orders;
CREATE TRIGGER trg_bwo_updated_at
  BEFORE UPDATE ON public.bb_whatsapp_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.bwo_set_updated_at();

-- RLS: allow service_role full access, anon read-only
ALTER TABLE public.bb_whatsapp_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_full_access" ON public.bb_whatsapp_orders
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "anon_read" ON public.bb_whatsapp_orders
  FOR SELECT TO anon USING (true);

-- n8n uses the Supabase REST API with service_role key, so it can INSERT/UPDATE.
-- The Prefer: resolution=merge-duplicates header in n8n needs a unique constraint
-- for upsert to work. We use conversation_id as the merge key.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bwo_conv_upsert
  ON public.bb_whatsapp_orders (conversation_id)
  WHERE conversation_id IS NOT NULL;

-- Enable Realtime so the dashboard updates live
ALTER PUBLICATION supabase_realtime ADD TABLE public.bb_whatsapp_orders;
