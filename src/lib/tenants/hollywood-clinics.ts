import type { TenantConfig } from '../tenant-config'

/**
 * Reference tenant — Hollywood Clinics. Acts as both the actual customer #1
 * AND the canonical example for the onboarding form (Phase 2) to clone.
 */
export const hollywoodClinics: TenantConfig = {
  slug: 'hollywood-clinics',
  name: 'Hollywood Clinics',
  tagline: 'Command Center',

  brand: {
    primary:      '#1a2138',
    primaryDeep:  '#141a2e',
    accent:       '#d4a04a',
    accentSoft:   '#e6c281',
    accentFaint:  '#fbf3e2',
    wordmarkFont: 'Georgia, "Times New Roman", serif',
    wordmarkItalic: true,
  },

  locale: {
    timezone: 'Africa/Cairo',
    currency: 'EGP',
    locale:   'en-GB',
  },

  tabs: ['campaigns', 'inbox', 'appointments'],

  connectors: {
    // Phase 1: Hollywood keeps Supabase since the bb-dashboard schema is being
    // adapted for the clinic. A customer without Supabase would swap to REST.
    appointments: {
      kind: 'supabase',
      table: 'bb_whatsapp_orders',
      realtimeChannel: 'appointments-live',
    },
    inbox: {
      kind: 'supabase',
      table: 'conversations',
    },
    campaigns: {
      kind: 'supabase',
      table: 'campaigns',
    },
  },

  features: {
    chatbotToggle: true,
  },
}
