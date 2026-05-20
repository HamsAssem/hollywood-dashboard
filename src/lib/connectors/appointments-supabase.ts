import type {
  Appointment,
  AppointmentSource,
  AppointmentStatus,
  ListAppointmentsQuery,
  ListAppointmentsResult,
} from './appointments'
import type { SupabaseConnectorConfig } from '@/lib/tenant-config'
import { getPublicServerClient } from '@/lib/chat/supabase-server'

interface NativeRow {
  id: string
  order_name: string | null
  customer_name: string | null
  customer_phone: string | null
  status: string
  delivery_date: string | null
  delivery_time: string | null
  delivery_location: string | null
  created_at: string
}

function toCanonical(row: NativeRow): Appointment {
  return {
    id: row.id,
    reference: row.order_name,
    customer_name: row.customer_name,
    customer_phone: row.customer_phone,
    status: row.status,
    appointment_date: row.delivery_date,
    appointment_time: row.delivery_time,
    branch: row.delivery_location,
    created_at: row.created_at,
  }
}

export class SupabaseAppointments implements AppointmentSource {
  constructor(private readonly cfg: SupabaseConnectorConfig) {}

  async list(q: ListAppointmentsQuery): Promise<ListAppointmentsResult> {
    const supabase = getPublicServerClient()
    const offset = (q.page - 1) * q.perPage
    const table = this.cfg.table

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let countQ: any = supabase.from(table).select('id', { count: 'exact', head: true })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let dataQ: any = supabase
      .from(table)
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + q.perPage - 1)

    if (q.status && q.status !== 'all') {
      countQ = countQ.eq('status', q.status)
      dataQ = dataQ.eq('status', q.status)
    }
    if (q.dateFrom) {
      const from = `${q.dateFrom}T00:00:00`
      countQ = countQ.gte('created_at', from)
      dataQ = dataQ.gte('created_at', from)
    }
    if (q.dateTo) {
      const to = `${q.dateTo}T23:59:59`
      countQ = countQ.lte('created_at', to)
      dataQ = dataQ.lte('created_at', to)
    }
    if (q.search && q.search.trim()) {
      const pattern = `%${q.search.trim()}%`
      const orFilter = `order_name.ilike.${pattern},customer_name.ilike.${pattern},customer_phone.ilike.${pattern},delivery_location.ilike.${pattern}`
      countQ = countQ.or(orFilter)
      dataQ = dataQ.or(orFilter)
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let countsQ: any = supabase.from(table).select('status')
    if (q.dateFrom) countsQ = countsQ.gte('created_at', `${q.dateFrom}T00:00:00`)
    if (q.dateTo) countsQ = countsQ.lte('created_at', `${q.dateTo}T23:59:59`)
    if (q.search && q.search.trim()) {
      const pattern = `%${q.search.trim()}%`
      countsQ = countsQ.or(`order_name.ilike.${pattern},customer_name.ilike.${pattern},customer_phone.ilike.${pattern},delivery_location.ilike.${pattern}`)
    }

    const [countRes, dataRes, countsRes] = await Promise.all([countQ, dataQ, countsQ])
    if (dataRes.error) throw dataRes.error

    const statusCounts: Record<string, number> = {}
    let totalAll = 0
    for (const r of (countsRes.data ?? []) as { status: string }[]) {
      statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1
      totalAll++
    }

    const total = countRes.count ?? totalAll
    return {
      data: ((dataRes.data ?? []) as NativeRow[]).map(toCanonical),
      pagination: {
        page: q.page,
        perPage: q.perPage,
        total,
        totalPages: Math.max(1, Math.ceil(total / q.perPage)),
      },
      statusCounts,
      totalAll,
    }
  }

  async updateStatus(id: string, status: AppointmentStatus): Promise<Appointment | null> {
    const supabase = getPublicServerClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = (await supabase
      .from(this.cfg.table)
      .update({ status })
      .eq('id', id)
      .select()
      .single()) as { data: NativeRow | null; error: { message: string } | null }
    if (error) throw error
    return data ? toCanonical(data) : null
  }
}
