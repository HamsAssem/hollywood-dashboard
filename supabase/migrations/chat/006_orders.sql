-- =========================================================================
-- BB Chat Agent — 006 Orders
-- =========================================================================
-- Orders created by the agent during a chat. Lightweight — BB's main
-- order system lives elsewhere (Shopify). This table is the agent's
-- working copy for "I placed an order during this conversation."
--
-- At sync time, these can be pushed to Shopify via an adapter — or used
-- purely as a record of agent-initiated orders to be fulfilled manually.
-- Decision on sync approach: deferred until after v1.
-- =========================================================================

CREATE TABLE IF NOT EXISTS chat.orders (
  id                  uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_number        text UNIQUE NOT NULL,            -- e.g. BB-CHAT-0001
  customer_id         uuid NOT NULL REFERENCES chat.customer_profiles(id) ON DELETE RESTRICT,
  conversation_id     uuid REFERENCES chat.conversations(id) ON DELETE SET NULL,
  items               jsonb NOT NULL,                  -- [{ sku, name_ar, qty, unit_price, subtotal }]
  subtotal_egp        numeric(10,2) NOT NULL,
  shipping_egp        numeric(10,2) NOT NULL DEFAULT 0,
  discount_egp        numeric(10,2) NOT NULL DEFAULT 0,
  total_egp           numeric(10,2) NOT NULL,
  payment_method      text NOT NULL CHECK (payment_method IN ('cod', 'instapay', 'card', 'wallet')),
  address             jsonb NOT NULL,                  -- { name, phone, governorate, area, street, building, floor, landmark, notes }
  status              text NOT NULL CHECK (status IN ('draft', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned', 'exchanged')) DEFAULT 'draft',
  shopify_order_id    text,                            -- populated when/if synced to Shopify
  shopify_synced_at   timestamptz,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_o_customer ON chat.orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_o_conversation ON chat.orders (conversation_id);
CREATE INDEX IF NOT EXISTS idx_o_status ON chat.orders (status);
CREATE INDEX IF NOT EXISTS idx_o_order_number ON chat.orders (order_number);

DROP TRIGGER IF EXISTS trg_o_updated_at ON chat.orders;
CREATE TRIGGER trg_o_updated_at
  BEFORE UPDATE ON chat.orders
  FOR EACH ROW
  EXECUTE FUNCTION chat.set_updated_at();

ALTER TABLE chat.orders ENABLE ROW LEVEL SECURITY;

-- =========================================================================
-- Auto-update customer lifetime stats when orders are confirmed
-- =========================================================================

CREATE OR REPLACE FUNCTION chat.update_customer_lifetime_on_order()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'confirmed' AND (OLD.status IS NULL OR OLD.status != 'confirmed') THEN
    UPDATE chat.customer_profiles
    SET
      lifetime_orders = lifetime_orders + 1,
      lifetime_value_egp = lifetime_value_egp + NEW.total_egp,
      updated_at = now()
    WHERE id = NEW.customer_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_o_update_lifetime ON chat.orders;
CREATE TRIGGER trg_o_update_lifetime
  AFTER INSERT OR UPDATE OF status ON chat.orders
  FOR EACH ROW
  EXECUTE FUNCTION chat.update_customer_lifetime_on_order();

-- =========================================================================
-- Order number sequence
-- =========================================================================
CREATE SEQUENCE IF NOT EXISTS chat.order_number_seq START 1;

CREATE OR REPLACE FUNCTION chat.next_order_number()
RETURNS text
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN 'BB-CHAT-' || LPAD(nextval('chat.order_number_seq')::text, 5, '0');
END;
$$;

COMMENT ON TABLE chat.orders IS
  'Orders created during an agent-led chat. Starts in draft, moves to pending on customer confirmation. Optional future Shopify sync.';
