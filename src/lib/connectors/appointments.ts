/**
 * Appointment data source — the canonical shape the UI consumes,
 * regardless of where the data actually lives (Supabase, customer REST API,
 * or a local mock).
 */

import { tenant } from '@/lib/tenant-config'

/** Canonical appointment record. Connector implementations map their native
 *  schema to this shape. */
export interface Appointment {
  id: string
  reference: string | null        // human-readable id (was order_name)
  customer_name: string | null
  customer_phone: string | null
  status: string                   // see APPOINTMENT_STATUSES
  appointment_date: string | null  // ISO date, e.g. "2026-06-15"
  appointment_time: string | null  // e.g. "14:30"
  branch: string | null            // clinic branch / location
  created_at: string               // ISO datetime
}

export const APPOINTMENT_STATUSES = [
  'confirmed',
  'date_selected',
  'time_selected',
  'completed',
  'delivered',  // → "Attended" in UI
  'canceled',
  'paid',
  'fulfilled', // → "Checked Out" in UI
] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export interface ListAppointmentsQuery {
  page: number
  perPage: number
  status?: string | null
  search?: string | null
  dateFrom?: string | null
  dateTo?: string | null
}

export interface ListAppointmentsResult {
  data: Appointment[]
  pagination: {
    page: number
    perPage: number
    total: number
    totalPages: number
  }
  statusCounts: Record<string, number>
  totalAll: number
}

export interface AppointmentSource {
  list(query: ListAppointmentsQuery): Promise<ListAppointmentsResult>
  updateStatus(id: string, status: AppointmentStatus): Promise<Appointment | null>
}

// =========================================================================
// Factory — picks the right adapter based on tenant.connectors.appointments
// =========================================================================
import { SupabaseAppointments } from './appointments-supabase'
import { RestAppointments } from './appointments-rest'
import { MockAppointments } from './appointments-mock'

let cached: AppointmentSource | null = null

export function getAppointmentSource(): AppointmentSource {
  if (cached) return cached
  const cfg = tenant.connectors.appointments
  if (!cfg) {
    cached = new MockAppointments({ kind: 'mock' })
    return cached
  }
  switch (cfg.kind) {
    case 'supabase':
      cached = new SupabaseAppointments(cfg)
      break
    case 'rest':
      cached = new RestAppointments(cfg)
      break
    case 'mock':
    default:
      cached = new MockAppointments(cfg)
      break
  }
  return cached
}

/** For tests / config swap — clears the singleton */
export function resetAppointmentSource() {
  cached = null
}
