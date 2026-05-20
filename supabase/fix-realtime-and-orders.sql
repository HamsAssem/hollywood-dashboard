-- =========================================================================
-- Fix Realtime + Orders — run this in Supabase SQL Editor
-- =========================================================================

-- 1. Ensure chat.messages and chat.conversations are in the realtime publication
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE chat.messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE chat.conversations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. RLS policies for anon SELECT on chat tables (required for Realtime to work)
-- Supabase Realtime only notifies clients whose role has SELECT access to the changed rows.
DROP POLICY IF EXISTS "anon_read_messages" ON chat.messages;
CREATE POLICY "anon_read_messages" ON chat.messages FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "anon_read_conversations" ON chat.conversations;
CREATE POLICY "anon_read_conversations" ON chat.conversations FOR SELECT TO anon USING (true);

-- 3. Fix bb_whatsapp_orders table (add updated_at if missing, recreate trigger)
ALTER TABLE public.bb_whatsapp_orders
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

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

-- 4. Unique index for n8n upsert on conversation_id
CREATE UNIQUE INDEX IF NOT EXISTS idx_bwo_conv_upsert
  ON public.bb_whatsapp_orders (conversation_id)
  WHERE conversation_id IS NOT NULL;

-- 5. bb_whatsapp_orders in realtime publication
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.bb_whatsapp_orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 6. RLS for bb_whatsapp_orders (anon read for Realtime + dashboard)
DROP POLICY IF EXISTS "anon_read" ON public.bb_whatsapp_orders;
CREATE POLICY "anon_read" ON public.bb_whatsapp_orders FOR SELECT TO anon USING (true);

-- Done! Realtime should now fire for chat.messages, chat.conversations, and bb_whatsapp_orders.
