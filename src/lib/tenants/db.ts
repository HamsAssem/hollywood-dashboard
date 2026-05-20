import type { TenantConfig, TabId } from '../tenant-config'
import { getPublicServerClient } from '../chat/supabase-server'

/** True when the server has the Supabase credentials it needs for writes. */
export function isServerSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

/** Error thrown when callers attempt DB writes without Supabase configured. */
export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super('Supabase env vars are not set — cannot read/write tenants table. Set NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY and run supabase_tenants_table.sql.')
    this.name = 'SupabaseNotConfiguredError'
  }
}

/** Shape of a row in the public.tenants table. */
interface TenantRow {
  id?: string
  slug: string
  name: string
  tagline: string | null
  brand: TenantConfig['brand']
  locale: TenantConfig['locale']
  tabs: TabId[]
  connectors: TenantConfig['connectors']
  features: TenantConfig['features']
  owner_email?: string | null
  created_at?: string
  updated_at?: string
}

export function rowToTenantConfig(row: TenantRow): TenantConfig {
  return {
    slug:       row.slug,
    name:       row.name,
    tagline:    row.tagline ?? undefined,
    brand:      row.brand,
    locale:     row.locale,
    tabs:       row.tabs,
    connectors: row.connectors ?? {},
    features:   row.features ?? {},
  }
}

export function tenantConfigToRow(cfg: TenantConfig, owner_email?: string | null): TenantRow {
  return {
    slug:        cfg.slug,
    name:        cfg.name,
    tagline:     cfg.tagline ?? null,
    brand:       cfg.brand,
    locale:      cfg.locale,
    tabs:        cfg.tabs,
    connectors:  cfg.connectors,
    features:    cfg.features ?? {},
    owner_email: owner_email ?? null,
  }
}

/**
 * Look up a tenant by slug. Returns null if not in the DB (or if Supabase
 * is not configured — callers should then check the built-in registry).
 */
export async function fetchTenantBySlug(slug: string): Promise<TenantConfig | null> {
  if (!isServerSupabaseConfigured()) return null
  try {
    const supabase = getPublicServerClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = (await supabase
      .from('tenants')
      .select('*')
      .eq('slug', slug)
      .maybeSingle()) as { data: TenantRow | null; error: { message: string } | null }
    if (error) {
      // 42P01 = relation does not exist (DDL hasn't been run yet) — silent fallback
      // Other errors should surface
      const msg = error.message ?? ''
      if (msg.includes('relation') && msg.includes('does not exist')) return null
      console.error('[fetchTenantBySlug]', msg)
      return null
    }
    return data ? rowToTenantConfig(data) : null
  } catch (e) {
    console.error('[fetchTenantBySlug] threw', e)
    return null
  }
}

export async function tenantSlugExists(slug: string): Promise<boolean> {
  if (!isServerSupabaseConfigured()) return false
  const tenant = await fetchTenantBySlug(slug)
  return tenant !== null
}

/**
 * Insert a new tenant row. Throws SupabaseNotConfiguredError if env vars
 * are missing, or other errors from Supabase (e.g. slug conflict).
 */
export async function insertTenant(cfg: TenantConfig, owner_email?: string | null): Promise<TenantConfig> {
  if (!isServerSupabaseConfigured()) throw new SupabaseNotConfiguredError()
  const supabase = getPublicServerClient()
  const row = tenantConfigToRow(cfg, owner_email)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = (await supabase
    .from('tenants')
    .insert(row)
    .select()
    .single()) as { data: TenantRow | null; error: { message: string; code?: string } | null }
  if (error) {
    // Friendly message for unique-violation on slug
    if (error.code === '23505' || /duplicate key/i.test(error.message)) {
      throw new Error(`Slug "${cfg.slug}" is already taken.`)
    }
    throw new Error(error.message)
  }
  if (!data) throw new Error('Tenant insert returned no row')
  return rowToTenantConfig(data)
}

/**
 * Patch an existing tenant row by slug. Only the columns we know about
 * are updated; ignores unknown fields.
 */
export async function updateTenant(slug: string, patch: Partial<TenantConfig>): Promise<TenantConfig> {
  if (!isServerSupabaseConfigured()) throw new SupabaseNotConfiguredError()
  const supabase = getPublicServerClient()
  const update: Partial<TenantRow> = {}
  if (patch.name !== undefined)       update.name = patch.name
  if (patch.tagline !== undefined)    update.tagline = patch.tagline ?? null
  if (patch.brand !== undefined)      update.brand = patch.brand
  if (patch.locale !== undefined)     update.locale = patch.locale
  if (patch.tabs !== undefined)       update.tabs = patch.tabs
  if (patch.connectors !== undefined) update.connectors = patch.connectors
  if (patch.features !== undefined)   update.features = patch.features ?? {}

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = (await supabase
    .from('tenants')
    .update(update)
    .eq('slug', slug)
    .select()
    .single()) as { data: TenantRow | null; error: { message: string } | null }
  if (error) throw new Error(error.message)
  if (!data) throw new Error(`No tenant found with slug "${slug}"`)
  return rowToTenantConfig(data)
}
