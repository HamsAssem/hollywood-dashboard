'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import type { TenantConfig } from '@/lib/tenant-config'

const TenantContext = createContext<TenantConfig | null>(null)

/** localStorage key for per-tenant overrides made via the Settings page. */
export function tenantOverrideKey(slug: string) {
  return `hollywood-dashboard:tenant-override:${slug}`
}

export function loadTenantOverride(slug: string): TenantConfig | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(tenantOverrideKey(slug))
    if (!raw) return null
    return JSON.parse(raw) as TenantConfig
  } catch {
    return null
  }
}

export function saveTenantOverride(t: TenantConfig) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(tenantOverrideKey(t.slug), JSON.stringify(t))
}

export function clearTenantOverride(slug: string) {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(tenantOverrideKey(slug))
}

/**
 * Wraps the dashboard with a tenant config. After mount, checks for a
 * localStorage override saved by the Settings page and applies it if present.
 *
 * CSS variables for brand colors are written to <html> on mount and whenever
 * the resolved tenant changes, so every component using COLORS.primary /
 * COLORS.accent etc. inherits the right colors automatically.
 */
export function TenantProvider({ tenant: initialTenant, children }: { tenant: TenantConfig; children: React.ReactNode }) {
  const [tenant, setTenant] = useState<TenantConfig>(initialTenant)

  // After hydration, prefer a localStorage override (saved via Settings)
  useEffect(() => {
    const override = loadTenantOverride(initialTenant.slug)
    if (override) setTenant(override)
    else setTenant(initialTenant)
  }, [initialTenant])

  // Sync CSS vars on every tenant change
  useEffect(() => {
    if (typeof document === 'undefined') return
    const r = document.documentElement
    r.style.setProperty('--color-primary',      tenant.brand.primary)
    r.style.setProperty('--color-primary-deep', tenant.brand.primaryDeep)
    r.style.setProperty('--color-accent',       tenant.brand.accent)
    r.style.setProperty('--color-accent-soft',  tenant.brand.accentSoft)
    r.style.setProperty('--color-accent-faint', tenant.brand.accentFaint)
  }, [tenant])

  return <TenantContext.Provider value={tenant}>{children}</TenantContext.Provider>
}

export function useTenant(): TenantConfig {
  const ctx = useContext(TenantContext)
  if (!ctx) throw new Error('useTenant must be used inside <TenantProvider>')
  return ctx
}

export function useTenantOptional(): TenantConfig | null {
  return useContext(TenantContext)
}

export function TenantCssVars({ tenant }: { tenant: TenantConfig }) {
  const css = `:root {
  --color-primary: ${tenant.brand.primary};
  --color-primary-deep: ${tenant.brand.primaryDeep};
  --color-accent: ${tenant.brand.accent};
  --color-accent-soft: ${tenant.brand.accentSoft};
  --color-accent-faint: ${tenant.brand.accentFaint};
}`
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}
