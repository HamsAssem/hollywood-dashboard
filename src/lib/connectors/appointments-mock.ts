import type {
  Appointment,
  AppointmentSource,
  AppointmentStatus,
  ListAppointmentsQuery,
  ListAppointmentsResult,
} from './appointments'
import type { MockConnectorConfig } from '@/lib/tenant-config'

const FIRST_NAMES = ['Sara', 'Omar', 'Layla', 'Hassan', 'Nour', 'Ahmed', 'Mariam', 'Karim']
const LAST_NAMES = ['Hassan', 'Mahmoud', 'Farouk', 'Saleh', 'El-Sayed', 'Nasr', 'Said']
const BRANCHES = ['Maadi', 'Zamalek', 'Heliopolis', 'New Cairo', '6th October']
const STATUSES: AppointmentStatus[] = ['confirmed', 'date_selected', 'time_selected', 'completed', 'delivered', 'canceled']

let store: Appointment[] | null = null

function ensureStore(count: number): Appointment[] {
  if (store) return store
  const now = Date.now()
  store = Array.from({ length: count }, (_, i) => {
    const offsetDays = i % 30
    const created = new Date(now - offsetDays * 86400_000)
    return {
      id: `mock-${i + 1}`,
      reference: `APT-${String(1000 + i)}`,
      customer_name: `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[i % LAST_NAMES.length]}`,
      customer_phone: `+201${String(100000000 + i * 1234).slice(0, 9)}`,
      status: STATUSES[i % STATUSES.length],
      appointment_date: new Date(now + (offsetDays - 5) * 86400_000).toISOString().slice(0, 10),
      appointment_time: ['09:00', '11:30', '14:00', '16:30', '18:00'][i % 5],
      branch: BRANCHES[i % BRANCHES.length],
      created_at: created.toISOString(),
    }
  })
  return store
}

export class MockAppointments implements AppointmentSource {
  constructor(private readonly cfg: MockConnectorConfig) {}

  async list(q: ListAppointmentsQuery): Promise<ListAppointmentsResult> {
    const all = ensureStore(this.cfg.rowCount ?? 75)
    let filtered = all
    if (q.status && q.status !== 'all') filtered = filtered.filter((r) => r.status === q.status)
    if (q.dateFrom) filtered = filtered.filter((r) => r.created_at >= `${q.dateFrom}T00:00:00`)
    if (q.dateTo) filtered = filtered.filter((r) => r.created_at <= `${q.dateTo}T23:59:59`)
    if (q.search) {
      const s = q.search.toLowerCase()
      filtered = filtered.filter(
        (r) =>
          (r.reference ?? '').toLowerCase().includes(s) ||
          (r.customer_name ?? '').toLowerCase().includes(s) ||
          (r.customer_phone ?? '').toLowerCase().includes(s) ||
          (r.branch ?? '').toLowerCase().includes(s),
      )
    }

    const statusCounts: Record<string, number> = {}
    for (const r of filtered) statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1

    const total = filtered.length
    const start = (q.page - 1) * q.perPage
    const page = filtered.slice(start, start + q.perPage)
    return {
      data: page,
      pagination: { page: q.page, perPage: q.perPage, total, totalPages: Math.max(1, Math.ceil(total / q.perPage)) },
      statusCounts,
      totalAll: total,
    }
  }

  async updateStatus(id: string, status: AppointmentStatus): Promise<Appointment | null> {
    const all = ensureStore(this.cfg.rowCount ?? 75)
    const row = all.find((r) => r.id === id)
    if (!row) return null
    row.status = status
    return row
  }
}
