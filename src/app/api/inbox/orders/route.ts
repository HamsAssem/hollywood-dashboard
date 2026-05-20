import { NextResponse } from 'next/server'
import {
  getAppointmentSource,
  APPOINTMENT_STATUSES,
  type AppointmentStatus,
} from '@/lib/connectors/appointments'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/inbox/orders?page=1&per_page=50&status=all&q=search&date_from=&date_to=
 *
 * Delegates to whichever AppointmentSource the active tenant configures
 * (Supabase / REST / mock). Response shape is preserved for backwards
 * compatibility with AppointmentsTab.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10))
    const perPage = Math.min(200, Math.max(1, parseInt(url.searchParams.get('per_page') ?? '50', 10)))
    const status = url.searchParams.get('status')
    const search = url.searchParams.get('q')
    const dateFrom = url.searchParams.get('date_from')
    const dateTo = url.searchParams.get('date_to')

    const source = getAppointmentSource()
    const result = await source.list({ page, perPage, status, search, dateFrom, dateTo })

    // Backwards-compatible response shape — AppointmentsTab still expects
    // delivery_date / delivery_time / delivery_location / order_name keys.
    const data = result.data.map((r) => ({
      id: r.id,
      order_id: r.id,
      order_name: r.reference,
      customer_name: r.customer_name,
      customer_phone: r.customer_phone,
      status: r.status,
      delivery_date: r.appointment_date,
      delivery_time: r.appointment_time,
      delivery_location: r.branch,
      created_at: r.created_at,
      updated_at: r.created_at,
    }))

    return NextResponse.json({
      success: true,
      data,
      pagination: result.pagination,
      statusCounts: result.statusCounts,
      totalAll: result.totalAll,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[appointments GET]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

/**
 * PATCH /api/inbox/orders
 * Body: { order_id: string, status: AppointmentStatus }
 */
export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as { order_id?: string; status?: string }
    const orderId = body.order_id
    const status = body.status as AppointmentStatus | undefined
    if (!orderId || !status) {
      return NextResponse.json({ success: false, error: 'order_id and status are required' }, { status: 400 })
    }
    if (!APPOINTMENT_STATUSES.includes(status)) {
      return NextResponse.json(
        { success: false, error: `invalid status: ${status}. Valid: ${APPOINTMENT_STATUSES.join(', ')}` },
        { status: 400 },
      )
    }
    const source = getAppointmentSource()
    const data = await source.updateStatus(orderId, status)
    return NextResponse.json({ success: true, data })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[appointments PATCH]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
