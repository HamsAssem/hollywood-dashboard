import { tenant as defaultTenant } from './tenant-config'

/**
 * Color tokens used across the UI.
 *
 * Brand colors are CSS variables — the active tenant's values are written
 * to <html> by TenantProvider, so swapping tenants at runtime recolors
 * every component that uses COLORS.primary / COLORS.accent / etc., with
 * zero code changes elsewhere. The fallback () after each var is the
 * default-tenant value (Hollywood) for SSR or test environments where
 * no provider is mounted.
 */
export const COLORS = {
  // Neutral utility tokens — fixed across tenants
  bg: '#f8fafc',
  card: '#ffffff',
  border: '#e2e8f0',
  green: '#059669',
  amber: '#d97706',
  red: '#dc2626',
  purple: '#7c3aed',
  text: '#1e293b',
  muted: '#64748b',
  bright: '#1e293b',

  // Brand tokens — CSS variables with fallbacks. Legacy aliases first.
  navy:        `var(--color-primary, ${defaultTenant.brand.primary})`,
  navyDeep:    `var(--color-primary-deep, ${defaultTenant.brand.primaryDeep})`,
  gold:        `var(--color-accent, ${defaultTenant.brand.accent})`,
  goldSoft:    `var(--color-accent-soft, ${defaultTenant.brand.accentSoft})`,
  goldFaint:   `var(--color-accent-faint, ${defaultTenant.brand.accentFaint})`,

  // Generic brand aliases (preferred for new code)
  primary:     `var(--color-primary, ${defaultTenant.brand.primary})`,
  primaryDeep: `var(--color-primary-deep, ${defaultTenant.brand.primaryDeep})`,
  accent:      `var(--color-accent, ${defaultTenant.brand.accent})`,
  accentSoft:  `var(--color-accent-soft, ${defaultTenant.brand.accentSoft})`,
  accentFaint: `var(--color-accent-faint, ${defaultTenant.brand.accentFaint})`,
} as const

export type ColorKey = keyof typeof COLORS

// =========================================================================
// All possible tabs. The TabBar filters this to the active tenant's list.
// =========================================================================
export type TabId = 'campaigns' | 'inbox' | 'appointments'

export const ALL_TABS: ReadonlyArray<{ id: TabId; label: string; icon: string }> = [
  { id: 'campaigns',    label: 'Campaigns',    icon: '📢' },
  { id: 'inbox',        label: 'Inbox',        icon: '📬' },
  { id: 'appointments', label: 'Appointments', icon: '📅' },
]

/** Legacy default — the default-tenant's tab list. Components inside a
 *  TenantProvider should derive this from useTenant() instead. */
export const TABS = ALL_TABS.filter((t) => defaultTenant.tabs.includes(t.id))

// =========================================================================
// Staff members and priority/threshold tokens — static across tenants.
// =========================================================================
export const STAFF_MEMBERS = [
  { id: 'staff-1', name: 'Agent 1' },
  { id: 'staff-2', name: 'Agent 2' },
  { id: 'staff-3', name: 'Agent 3' },
  { id: 'staff-4', name: 'Agent 4' },
  { id: 'staff-5', name: 'Agent 5' },
] as const

export const PRIORITY_CONFIG = {
  urgent: { label: 'Urgent', color: '#dc2626', bg: '#fef2f2', icon: '🔴', sortOrder: 0 },
  vip:    { label: 'VIP',    color: '#7c3aed', bg: '#f5f3ff', icon: '⭐', sortOrder: 1 },
  active: { label: 'Active', color: '#059669', bg: '#f0fdf4', icon: '🟢', sortOrder: 2 },
  new:    { label: 'New',    color: '#0284c7', bg: '#f0f9ff', icon: '🔵', sortOrder: 3 },
  idle:   { label: 'Idle',   color: '#94a3b8', bg: '#f8fafc', icon: '⚪', sortOrder: 4 },
} as const

export const THRESHOLDS = {
  returnRate:     { green: 0,        amberMax: 15 },
  discountRate:   { greenMax: 15,    amberMax: 20 },
  aov:            { greenMin: 10000, amberMin: 6000 },
  roas:           { greenMin: 10,    amberMin: 5 },
  frequency:      { greenMax: 1.6,   amberMax: 1.8 },
  bounceRate:     { greenMax: 70,    amberMax: 85 },
  unfulfilled:    { greenMax: 20,    amberMax: 50 },
  cvr:            { greenMin: 1,     amberMin: 0.3 },
  fulfillmentAge: { greenMax: 2,     amberMax: 4 },
} as const
