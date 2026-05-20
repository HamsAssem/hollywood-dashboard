-- =========================================================================
-- BB Chat Agent — 005 Products Catalog
-- =========================================================================
-- Central product catalog the agent queries for price/stock/name/photo.
-- NOTE: This duplicates data that partially lives in public.bb_inventory and
-- public.bb_product_performance, but those are analytics-oriented and don't
-- have clean name/price/image columns. chat.products is the agent's view.
--
-- Ingest source TBD — likely a sync script that pulls from Shopify API or
-- joins the bb_* tables. Do NOT create a cross-schema trigger from public.
-- =========================================================================

CREATE TABLE IF NOT EXISTS chat.products (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  sku               text UNIQUE NOT NULL,
  shopify_id        text UNIQUE,                      -- for future Shopify sync
  name_ar           text NOT NULL,
  name_en           text,
  description_ar    text,
  description_en    text,
  category          text,
  subcategory       text,
  brand             text,
  price_egp         numeric(10,2) NOT NULL,
  compare_at_egp    numeric(10,2),                    -- for "was X, now Y" phrasing
  stock             int NOT NULL DEFAULT 0,
  low_stock_threshold int NOT NULL DEFAULT 5,
  image_url         text,
  image_urls        text[] NOT NULL DEFAULT '{}',     -- multiple angles
  image_embedding   vector(256),                      -- for photo-to-product lookup
  text_search       tsvector
    GENERATED ALWAYS AS (
      setweight(to_tsvector('simple', coalesce(name_ar, '')), 'A') ||
      setweight(to_tsvector('simple', coalesce(name_en, '')), 'A') ||
      setweight(to_tsvector('simple', coalesce(description_ar, '')), 'B') ||
      setweight(to_tsvector('simple', coalesce(description_en, '')), 'B') ||
      setweight(to_tsvector('simple', coalesce(category, '')), 'C')
    ) STORED,
  tags              text[] NOT NULL DEFAULT '{}',
  active            boolean NOT NULL DEFAULT true,
  last_synced_at    timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_p_sku ON chat.products (sku);
CREATE INDEX IF NOT EXISTS idx_p_active_stock ON chat.products (active, stock) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_p_text_search ON chat.products USING gin (text_search) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_p_name_trgm ON chat.products USING gin (name_ar gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_p_tags ON chat.products USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_p_image_embedding
  ON chat.products
  USING hnsw (image_embedding vector_cosine_ops)
  WHERE active = true AND image_embedding IS NOT NULL;

DROP TRIGGER IF EXISTS trg_p_updated_at ON chat.products;
CREATE TRIGGER trg_p_updated_at
  BEFORE UPDATE ON chat.products
  FOR EACH ROW
  EXECUTE FUNCTION chat.set_updated_at();

ALTER TABLE chat.products ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE chat.products IS
  'Product catalog used by the chat agent. Synced from Shopify / BB inventory sources. Includes image embeddings for photo-to-product lookup.';

-- =========================================================================
-- Agent tool: image-based product search
-- =========================================================================
CREATE OR REPLACE FUNCTION chat.search_products_by_image(
  query_embedding vector(256),
  match_count int DEFAULT 3,
  min_similarity float DEFAULT 0.6
)
RETURNS TABLE (
  id uuid,
  sku text,
  name_ar text,
  price_egp numeric,
  stock int,
  image_url text,
  similarity float
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.sku,
    p.name_ar,
    p.price_egp,
    p.stock,
    p.image_url,
    1 - (p.image_embedding <=> query_embedding) AS similarity
  FROM chat.products p
  WHERE p.active = true
    AND p.image_embedding IS NOT NULL
    AND 1 - (p.image_embedding <=> query_embedding) >= min_similarity
  ORDER BY p.image_embedding <=> query_embedding
  LIMIT match_count;
END;
$$;
