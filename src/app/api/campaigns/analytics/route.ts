import { NextResponse } from 'next/server'
import { getPublicServerClient } from '@/lib/chat/supabase-server'
import { fetchOrdersInRange } from '@/lib/shopify'

export const dynamic = 'force-dynamic'

/**
 * GET /api/campaigns/analytics?campaign_id=<uuid>
 *
 * Returns funnel metrics for a single campaign:
 *   sent → delivered → read → orders → revenue
 *
 * Delivered/read tracked via Meta webhook status callbacks in handleStatus.
 * Orders tracked by matching the campaign's discount_code against Shopify orders.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const campaignId = searchParams.get('campaign_id')
    if (!campaignId) {
      return NextResponse.json(
        { success: false, error: 'campaign_id query param is required' },
        { status: 400 },
      )
    }

    const supabase = getPublicServerClient()

    // Fetch campaign summary counts
    // Try with discount_code first; fall back to without if column doesn't exist yet
    let campaign: Record<string, unknown> | null = null
    {
      const { data, error } = await supabase
        .from('campaigns')
        .select(
          'id, name, status, sent_count, failed_count, delivered_count, read_count, orders_count, revenue, started_at, completed_at, recipients, discount_code',
        )
        .eq('id', campaignId)
        .single()
      if (error && error.message?.includes('discount_code')) {
        // Column doesn't exist yet — retry without it
        const { data: d2, error: e2 } = await supabase
          .from('campaigns')
          .select(
            'id, name, status, sent_count, failed_count, delivered_count, read_count, orders_count, revenue, started_at, completed_at, recipients',
          )
          .eq('id', campaignId)
          .single()
        if (e2 || !d2) {
          return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 })
        }
        campaign = d2 as Record<string, unknown>
      } else if (error || !data) {
        return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 })
      } else {
        campaign = data as Record<string, unknown>
      }
    }

    // Fetch individual message rows for detail table
    const { data: messages } = await supabase
      .from('campaign_messages')
      .select('id, phone, customer_name, status, clicked, click_payload, delivered_at, read_at, clicked_at, failed_at, error_message, created_at, order_id, order_name, order_total, ordered_at')
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: true })

    const totalRecipients = Array.isArray(campaign.recipients)
      ? (campaign.recipients as unknown[]).length
      : 0

    // Recalculate delivery counts from campaign_messages
    let sent = 0, failed = 0, delivered = 0, read = 0
    if (messages && messages.length > 0) {
      for (const m of messages) {
        if (m.status === 'failed') { failed++ } else { sent++ }
        if (m.status === 'delivered' || m.status === 'read') delivered++
        if (m.status === 'read') read++
      }
    } else {
      sent = (campaign.sent_count as number) ?? 0
      failed = (campaign.failed_count as number) ?? 0
      delivered = (campaign.delivered_count as number) ?? 0
      read = (campaign.read_count as number) ?? 0
    }

    // ── Track orders by discount code via Shopify ──────────────────
    let orders = 0
    let revenue = 0
    interface OrderMatch {
      order_id: string
      order_name: string
      customer_name: string | null
      customer_phone: string | null
      total_price: string
      created_at: string
      discount_code: string
    }
    let matchedOrders: OrderMatch[] = []

    const discountCode = campaign.discount_code as string | null
    if (discountCode && campaign.started_at) {
      try {
        const campaignDate = new Date(campaign.started_at as string)
        const lookbackStart = new Date(campaignDate.getTime() - 1 * 24 * 60 * 60 * 1000).toISOString()
        const lookForward = new Date(campaignDate.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()

        const shopifyOrders = await fetchOrdersInRange(lookbackStart, lookForward)
        const codeUpper = discountCode.toUpperCase()

        for (const o of shopifyOrders) {
          const usedCodes = o.discount_codes ?? []
          const match = usedCodes.find((dc) => dc.code.toUpperCase() === codeUpper)
          if (!match) continue

          const customerName = o.customer
            ? `${o.customer.first_name} ${o.customer.last_name}`.trim()
            : null
          matchedOrders.push({
            order_id: String(o.id),
            order_name: o.name,
            customer_name: customerName,
            customer_phone: o.customer?.phone ?? '',
            total_price: o.total_price,
            created_at: o.created_at,
            discount_code: match.code,
          })
          orders++
          revenue += parseFloat(o.total_price) || 0
        }
      } catch (e) {
        console.error('[campaign analytics] Shopify discount lookup failed:', e)
        orders = (campaign.orders_count as number) ?? 0
        revenue = Number(campaign.revenue ?? 0)
      }
    } else {
      orders = (campaign.orders_count as number) ?? 0
      revenue = Number(campaign.revenue ?? 0)
    }

    const funnel = {
      total_recipients: totalRecipients,
      sent,
      failed,
      delivered,
      read,
      orders,
      revenue,
    }

    return NextResponse.json({
      success: true,
      data: {
        campaign: {
          id: campaign.id,
          name: campaign.name,
          status: campaign.status,
          started_at: campaign.started_at,
          completed_at: campaign.completed_at,
        },
        funnel,
        messages: messages ?? [],
        matched_orders: matchedOrders,
      },
    })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
