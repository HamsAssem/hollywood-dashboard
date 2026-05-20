import type { TenantConfig } from '../tenant-config'
import { hollywoodClinics } from './hollywood-clinics'
import { smileDental } from './smile-dental'
import { fetchTenantBySlug } from './db'

export { hollywoodClinics, smileDental }
export * from './db'

/**
 * Registry of built-in tenants keyed by slug. These slugs are "reserved" —
 * the wizard rejects them when a customer tries to onboard. Useful as
 * default examples and as a fallback when the DB isn't configured yet.
 */
export const TENANT_REGISTRY: Record<string, TenantConfig> = {
  [hollywoodClinics.slug]: hollywoodClinics,
  [smileDental.slug]:      smileDental,
}

/** Slugs that the wizard must not allow new customers to claim. */
export const RESERVED_SLUGS: ReadonlyArray<string> = Object.keys(TENANT_REGISTRY)

/**
 * Resolve a tenant by URL slug. Lookup order:
 *   1. Supabase `tenants` table (if env vars are set + table exists)
 *   2. Built-in registry (hollywoodClinics, smileDental)
 *   3. null → caller should respond with 404
 */
export async function resolveTenant(slug: string): Promise<TenantConfig | null> {
  if (!slug) return null
  const fromDb = await fetchTenantBySlug(slug)
  if (fromDb) return fromDb
  return TENANT_REGISTRY[slug] ?? null
}

/** List all known slugs (built-in only — Phase 5 will merge DB rows). */
export async function listTenantSlugs(): Promise<string[]> {
  return Object.keys(TENANT_REGISTRY)
}
