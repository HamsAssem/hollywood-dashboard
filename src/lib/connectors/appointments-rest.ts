import type {
  Appointment,
  AppointmentSource,
  AppointmentStatus,
  ListAppointmentsQuery,
  ListAppointmentsResult,
} from './appointments'
import type { RestConnectorConfig, RestFieldMapping } from '@/lib/tenant-config'

/**
 * Generic REST adapter. The tenant points at their own API; we send standard
 * query params and remap their response field names to our canonical shape.
 *
 * Expected upstream contract (minimum):
 *   GET {baseUrl}{listPath}?page=&per_page=&status=&q=&date_from=&date_to=
 *   → { data: [...rows], total?: number, status_counts?: { [k]: n } }
 *
 * Per-row fields are remapped via cfg.fieldMap. Missing fields → null.
 */
export class RestAppointments implements AppointmentSource {
  constructor(private readonly cfg: RestConnectorConfig) {}

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'content-type': 'application/json' }
    if (this.cfg.authToken) h['authorization'] = `Bearer ${this.cfg.authToken}`
    return h
  }

  private remap(row: Record<string, unknown>): Appointment {
    const m: RestFieldMapping = this.cfg.fieldMap ?? {}
    const pick = (canonical: keyof Appointment, mapKey: keyof RestFieldMapping): unknown => {
      const sourceKey = m[mapKey] || (canonical as string)
      return row[sourceKey]
    }
    return {
      id: String(pick('id', 'id') ?? ''),
      reference: (pick('reference', 'reference') as string | null) ?? null,
      customer_name: (pick('customer_name', 'customer_name') as string | null) ?? null,
      customer_phone: (pick('customer_phone', 'customer_phone') as string | null) ?? null,
      status: String(pick('status', 'status') ?? ''),
      appointment_date: (pick('appointment_date', 'appointment_date') as string | null) ?? null,
      appointment_time: (pick('appointment_time', 'appointment_time') as string | null) ?? null,
      branch: (pick('branch', 'branch') as string | null) ?? null,
      created_at: String(pick('created_at', 'created_at') ?? new Date().toISOString()),
    }
  }

  async list(q: ListAppointmentsQuery): Promise<ListAppointmentsResult> {
    const params = new URLSearchParams()
    params.set('page', String(q.page))
    params.set('per_page', String(q.perPage))
    if (q.status && q.status !== 'all') params.set('status', q.status)
    if (q.search) params.set('q', q.search)
    if (q.dateFrom) params.set('date_from', q.dateFrom)
    if (q.dateTo) params.set('date_to', q.dateTo)

    const res = await fetch(`${this.cfg.baseUrl}${this.cfg.listPath}?${params}`, {
      headers: this.headers(),
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`REST adapter: ${res.status} ${res.statusText}`)
    const json = (await res.json()) as {
      data?: Record<string, unknown>[]
      total?: number
      status_counts?: Record<string, number>
    }

    const data = (json.data ?? []).map((r) => this.remap(r))
    const statusCounts = json.status_counts ?? {}
    const totalAll = json.total ?? data.length
    return {
      data,
      pagination: {
        page: q.page,
        perPage: q.perPage,
        total: totalAll,
        totalPages: Math.max(1, Math.ceil(totalAll / q.perPage)),
      },
      statusCounts,
      totalAll,
    }
  }

  async updateStatus(id: string, status: AppointmentStatus): Promise<Appointment | null> {
    if (!this.cfg.updatePath) {
      throw new Error('REST adapter: updatePath not configured — cannot patch status')
    }
    const url = this.cfg.baseUrl + this.cfg.updatePath.replace('{id}', encodeURIComponent(id))
    const res = await fetch(url, {
      method: 'PATCH',
      headers: this.headers(),
      body: JSON.stringify({ status }),
    })
    if (!res.ok) throw new Error(`REST adapter PATCH: ${res.status} ${res.statusText}`)
    const json = (await res.json()) as { data?: Record<string, unknown> }
    return json.data ? this.remap(json.data) : null
  }
}
