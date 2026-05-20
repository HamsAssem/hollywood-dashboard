import type { TenantConfig } from '../tenant-config'

/**
 * Example tenant — Smile Dental Cairo. Shows what a clinic without Shopify
 * looks like: green/white palette, REST connector pointing at their own API.
 *
 * To activate: edit src/lib/tenant-config.ts and replace the import/export
 * at the bottom with `smileDental`.
 */
export const smileDental: TenantConfig = {
  slug: 'smile-dental',
  name: 'Smile Dental',
  tagline: 'Operations Hub',

  brand: {
    primary:      '#0f3d2e',  // forest green
    primaryDeep:  '#082619',
    accent:       '#22c55e',  // bright green
    accentSoft:   '#86efac',
    accentFaint:  '#dcfce7',
    wordmarkFont: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    wordmarkItalic: false,
  },

  locale: {
    timezone: 'Africa/Cairo',
    currency: 'EGP',
    locale:   'en-GB',
  },

  // Only two tabs for this clinic — no campaigns yet
  tabs: ['inbox', 'appointments'],

  connectors: {
    appointments: {
      kind: 'rest',
      baseUrl: 'https://api.smiledental.example',
      listPath: '/v1/appointments',
      updatePath: '/v1/appointments/{id}',
      pagination: 'page',
      fieldMap: {
        id: 'booking_id',
        reference: 'booking_ref',
        customer_name: 'patient_full_name',
        customer_phone: 'patient_phone',
        status: 'booking_status',
        appointment_date: 'scheduled_for_date',
        appointment_time: 'scheduled_for_time',
        branch: 'clinic_name',
        created_at: 'created_at',
      },
    },
    inbox: {
      kind: 'mock',
      rowCount: 20,
    },
  },

  features: {
    chatbotToggle: false,
  },
}
