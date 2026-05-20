/**
 * Tenant config — single source of truth for everything that varies between
 * companies using this dashboard. Swapping out the exported `tenant` constant
 * (or, later, reading it from a Supabase `tenants` row) rebrands and
 * re-sources the whole dashboard.
 *
 * Phase 1: hard-coded export. Phase 2: looked up by slug from the DB.
 */

export type TabId = 'campaigns' | 'inbox' | 'appointments'

export type ConnectorKind = 'supabase' | 'rest' | 'mock'

/**
 * REST connector field mapping — lets a tenant point at their own API where
 * fields are named differently. Maps their field names to our canonical names.
 * Any field left blank uses the canonical name as the source.
 */
export interface RestFieldMapping {
  id?: string
  reference?: string         // → canonical "reference" (was order_name)
  customer_name?: string
  customer_phone?: string
  status?: string
  appointment_date?: string
  appointment_time?: string
  branch?: string
  created_at?: string
}

export interface RestConnectorConfig {
  kind: 'rest'
  /** Base URL of the customer's API, e.g. https://api.smiledental.eg */
  baseUrl: string
  /** Optional bearer token sent as Authorization: Bearer <token>. Server-side only. */
  authToken?: string
  /** Path appended to baseUrl for listing appointments, e.g. /v1/appointments */
  listPath: string
  /** Path template for updating one row, e.g. /v1/appointments/{id} */
  updatePath?: string
  /** Per-field rename map */
  fieldMap?: RestFieldMapping
  /** Pagination style — keep it simple for now */
  pagination?: 'offset' | 'page' | 'none'
}

export interface SupabaseConnectorConfig {
  kind: 'supabase'
  /** Postgres table name (in public schema) */
  table: string
  /** Optional realtime channel name; omit to disable realtime */
  realtimeChannel?: string
}

export interface MockConnectorConfig {
  kind: 'mock'
  /** Number of fake rows to generate */
  rowCount?: number
}

export type ConnectorConfig = RestConnectorConfig | SupabaseConnectorConfig | MockConnectorConfig

export interface TenantConfig {
  /** URL-friendly identifier, e.g. "hollywood-clinics" */
  slug: string
  /** Display name shown in the header */
  name: string
  /** Short tagline shown under the brand name in the header */
  tagline?: string

  brand: {
    /** Primary dark color (header background, navy in Hollywood's case) */
    primary: string
    /** Deeper variant of primary for hover/active states */
    primaryDeep: string
    /** Accent / call-to-action color (gold in Hollywood's case) */
    accent: string
    /** Lighter version of the accent for hover/highlight */
    accentSoft: string
    /** Very light tinted bg derived from accent */
    accentFaint: string
    /** Display name in the gold serif wordmark (defaults to `name`) */
    wordmark?: string
    /** Font family for the wordmark */
    wordmarkFont?: string
    /** Italic or upright wordmark */
    wordmarkItalic?: boolean
  }

  locale: {
    /** IANA timezone, e.g. "Africa/Cairo" */
    timezone: string
    /** ISO currency code, e.g. "EGP" */
    currency: string
    /** BCP 47 language tag for number/date formatting */
    locale: string
  }

  /** Which tabs to mount, in order */
  tabs: TabId[]

  /** Per-data-type connector configuration */
  connectors: {
    appointments?: ConnectorConfig
    inbox?: ConnectorConfig
    campaigns?: ConnectorConfig
  }

  /** Feature flags */
  features?: {
    chatbotToggle?: boolean
  }
}

// =========================================================================
// Active tenant — change this import (or, later, hydrate from DB) to rebrand.
// =========================================================================
import { hollywoodClinics } from './tenants/hollywood-clinics'

export const tenant: TenantConfig = hollywoodClinics
