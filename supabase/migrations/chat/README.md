# BB Chat Agent — Database Migrations

These migrations create the `chat` schema for the BB Customer Chat Agent.

## Isolation guarantees

- **New schema only** — `chat`. Zero touches to `public` schema where BB Dashboard, BB Brain, and AI Trader tables live (57 tables untouched).
- **No foreign keys across schemas** — `chat.*` tables never reference `public.*` tables. Cross-schema reads happen in application code, not DB constraints.
- **No triggers on existing tables** — BB Brain + dashboard workflows stay identical.
- **RLS enabled on every table** — matches existing project convention.
- **Idempotent** — every statement uses `IF NOT EXISTS` so re-running is safe.

## Apply order (strict)

1. `001_schema.sql` — CREATE SCHEMA + enable pgvector extension
2. `002_customer_profiles.sql` — customer identity table
3. `003_conversations_messages.sql` — conversation + message tables
4. `004_knowledge_chunks.sql` — RAG knowledge base with pgvector
5. `005_products.sql` — product catalog with image embeddings
6. `006_orders.sql` — orders placed by the agent

## How to apply

**DO NOT apply until Ahmed has reviewed every file.**

When approved, apply via Supabase MCP `apply_migration` one file at a time, in order, with a backup snapshot before the first apply.

## Rollback

To remove everything and return the DB to its current state:

```sql
DROP SCHEMA IF EXISTS chat CASCADE;
```

This leaves `public` schema 100% untouched. Single-command rollback.
