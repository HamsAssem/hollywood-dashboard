-- =========================================================================
-- BB Chat Agent — 004 Knowledge Base (RAG)
-- =========================================================================
-- Stores FAQ, return policy, shipping rules, product knowledge etc.
-- Embedded with Voyage AI voyage-3-lite (256 dimensions).
-- =========================================================================

CREATE TABLE IF NOT EXISTS chat.knowledge_chunks (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  source            text NOT NULL CHECK (source IN ('faq', 'return_policy', 'shipping', 'payment', 'product_general', 'brand', 'staff_training', 'other')),
  title             text NOT NULL,
  content           text NOT NULL,                  -- the actual text the agent will read
  language          text CHECK (language IN ('ar', 'en', 'both')) DEFAULT 'both',
  tags              text[] NOT NULL DEFAULT '{}',
  embedding         vector(256),                    -- voyage-3-lite default, or 1536 for openai text-embedding-3-small
  priority          int NOT NULL DEFAULT 0,         -- higher = more important, nudges ranking
  active            boolean NOT NULL DEFAULT true,
  created_by        uuid,                           -- staff id who wrote/edited it
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- HNSW index for cosine similarity (fast nearest-neighbor at small scale)
CREATE INDEX IF NOT EXISTS idx_kc_embedding
  ON chat.knowledge_chunks
  USING hnsw (embedding vector_cosine_ops)
  WHERE active = true;

CREATE INDEX IF NOT EXISTS idx_kc_source ON chat.knowledge_chunks (source) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_kc_tags ON chat.knowledge_chunks USING gin (tags) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_kc_title_trgm ON chat.knowledge_chunks USING gin (title gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_kc_updated_at ON chat.knowledge_chunks;
CREATE TRIGGER trg_kc_updated_at
  BEFORE UPDATE ON chat.knowledge_chunks
  FOR EACH ROW
  EXECUTE FUNCTION chat.set_updated_at();

ALTER TABLE chat.knowledge_chunks ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE chat.knowledge_chunks IS
  'RAG knowledge base. Embedded via Voyage AI. Queried by agent on every turn for top 3 relevant chunks.';

-- =========================================================================
-- Helper function: semantic search for the agent tool
-- =========================================================================
CREATE OR REPLACE FUNCTION chat.search_knowledge(
  query_embedding vector(256),
  match_count int DEFAULT 3,
  min_similarity float DEFAULT 0.5
)
RETURNS TABLE (
  id uuid,
  title text,
  content text,
  source text,
  similarity float
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    k.id,
    k.title,
    k.content,
    k.source,
    1 - (k.embedding <=> query_embedding) AS similarity
  FROM chat.knowledge_chunks k
  WHERE k.active = true
    AND k.embedding IS NOT NULL
    AND 1 - (k.embedding <=> query_embedding) >= min_similarity
  ORDER BY k.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

COMMENT ON FUNCTION chat.search_knowledge IS
  'Agent tool: returns top K knowledge chunks by cosine similarity to a query embedding.';
