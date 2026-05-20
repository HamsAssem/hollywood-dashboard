-- =========================================================================
-- Tenants table — Phase 2/3 backbone for multi-tenant routing.
--
-- Phase 2 (current): the onboarding wizard generates a TypeScript file
--   for the customer to drop into src/lib/tenants/. No DB write yet.
--
-- Phase 3 (next): the wizard writes a row here keyed by `slug`. The
--   `/[slug]` route resolves the active tenant by reading from this table.
-- =========================================================================

create extension if not exists "pgcrypto";

create table if not exists public.tenants (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,47}$'),
  name         text not null,
  tagline      text,
  brand        jsonb not null,                  -- { primary, primaryDeep, accent, accentSoft, accentFaint, wordmarkFont, wordmarkItalic }
  locale       jsonb not null,                  -- { timezone, currency, locale }
  tabs         text[] not null,                 -- ['campaigns','inbox','appointments']
  connectors   jsonb not null default '{}'::jsonb,
  features     jsonb not null default '{}'::jsonb,
  owner_email  text,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

create index if not exists tenants_slug_idx on public.tenants (slug);

-- updated_at trigger
create or replace function public.set_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

drop trigger if exists tenants_updated_at on public.tenants;
create trigger tenants_updated_at before update on public.tenants
  for each row execute function public.set_updated_at();

-- Row-level security — when ready, enable and write policies per your auth model.
-- alter table public.tenants enable row level security;
-- create policy "tenants_read_own" on public.tenants for select using (owner_email = auth.email());
