-- =========================================================================
-- BB Chat Agent — 001 Schema Setup
-- =========================================================================
-- Creates the isolated 'chat' schema and enables pgvector for RAG + image
-- similarity search. Safe to run multiple times (IF NOT EXISTS everywhere).
--
-- Affects: new schema + extensions only. No existing tables touched.
-- =========================================================================

CREATE SCHEMA IF NOT EXISTS chat;

COMMENT ON SCHEMA chat IS
  'Isolated schema for BB Customer Chat Agent. All tables here are independent from public schema (BB Dashboard, BB Brain, AI Trader). Do not add cross-schema foreign keys.';

-- pgvector for embeddings (knowledge base + product images)
CREATE EXTENSION IF NOT EXISTS vector;

-- uuid-ossp for default UUID generation (Supabase usually has this already)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- pg_trgm for fuzzy text search on products (Arabic substring matching)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
