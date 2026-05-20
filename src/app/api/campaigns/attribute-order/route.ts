import { NextResponse } from 'next/server'
import { getPublicServerClient } from '@/lib/chat/supabase-server'
import { normalisePhone } from '@/lib/whatsapp/client'

export const dynamic = 'force-dynamic'

/**
 * GET /api/campaigns/attribute-order?backfill=true
 *
 * One-time backfill: scans bb_whatsapp_orders from the last 7 days and
 * matches them to campaign_messages by phone. Attributes any matches.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    if (searchParams.get('backfill') !== 'true') {
      return NextResponse.json({ success: false, error: 'Use ?backfill=true' }, { status: 400 })
    }

    const supabase = getPublicServerClient()
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

    // Get all recent orders
    const { data: orders } = await supabase
      .from('bb_whatsapp_orders')
      .select('order_id, order_name, customer_phone, customer_name, created_at')
      .gte('created_at', sevenDaysAgo)

    if (!orders || orders.length === 0) {
      return NextResponse.json({ success: true, message: 'No recent orders to backfill', attributed: 0 })
    }

    let attributed = 0
    const results: Array<{ order: string; phone: string; matched: boolean }> = []

    for (const order of orders) {
      const phone = normalisePhone(order.customer_phone)
      if (!phone || phone.length < 8) {
        results.push({ order: order.order_name, phone: order.customer_phone, matched: false })
        continue
      }

      // Find matching campaign message
      const { data: cmRow } = await supabase
        .from('campaign_messages')
        .select('id, campaign_id')
        .eq('phone', phone)
        .gte('created_at', sevenDaysAgo)
        .is('order_id', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!cmRow) {
        results.push({ order: order.order_name, phone, matched: false })
        continue
      }

      const now = new Date().toISOString()
      await supabase.from('campaign_messages').update({
        order_id: String(order.order_id ?? order.order_name),
        order_name: order.order_name || null,
        order_total: 0,
        ordered_at: order.created_at || now,
        customer_name: order.customer_name || null,
      }).eq('id', cmRow.id)

      await refreshCampaignCounts(cmRow.campaign_id, supabase)
      attributed++
      results.push({ order: order.order_name, phone, matched: true })
    }

    return NextResponse.json({ success: true, attributed, total_orders: orders.length, results })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns/attribute-order backfill]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

/**
 * POST /api/campaigns/attribute-order
 *
 * Called from n8n after every new Shopify order.
 * Checks if the customer's phone matches a campaign_messages row
 * sent within the last 7 days. If so, updates it with order details
 * and refreshes the cached counts on the campaigns table.
 *
 * Body: { phone, order_id, order_name, order_total }
 */
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { phone: rawPhone, order_id, order_name, order_total } = body as {
      phone: string
      order_id: string
      order_name: string
      order_total: string | number
    }

    if (!rawPhone || !order_id) {
      return NextResponse.json(
        { success: false, error: 'phone and order_id are required' },
        { status: 400 },
      )
    }

    const phone = normalisePhone(rawPhone)
    if (!phone || phone.length < 8) {
      return NextResponse.json(
        { success: false, error: 'Invalid phone number' },
        { status: 400 },
      )
    }

    const supabase = getPublicServerClient()
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

    // Find the most recent campaign message sent to this phone within 7 days
    // that doesn't already have an order attributed
    const { data: cmRow } = await supabase
      .from('campaign_messages')
      .select('id, campaign_id')
      .eq('phone', phone)
      .gte('created_at', sevenDaysAgo)
      .is('order_id', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!cmRow) {
      // No matching campaign message — not a campaign-attributed order
      return NextResponse.json({ success: true, attributed: false, reason: 'no matching campaign message' })
    }

    // Update the campaign_messages row with order details
    const now = new Date().toISOString()
    await supabase.from('campaign_messages').update({
      order_id: String(order_id),
      order_name: order_name || null,
      order_total: Number(order_total) || 0,
      ordered_at: now,
    }).eq('id', cmRow.id)

    // Refresh cached counts on the campaigns table
    await refreshCampaignCounts(cmRow.campaign_id, supabase)

    console.log(`[campaign attribution] order ${order_name} attributed to campaign ${cmRow.campaign_id} for phone ${phone}`)

    return NextResponse.json({
      success: true,
      attributed: true,
      campaign_id: cmRow.campaign_id,
      campaign_message_id: cmRow.id,
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns/attribute-order]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

async function refreshCampaignCounts(
  campaignId: string,
  supabase: ReturnType<typeof getPublicServerClient>,
) {
  const { data: rows } = await supabase
    .from('campaign_messages')
    .select('status, clicked, order_id, order_total')
    .eq('campaign_id', campaignId)

  if (!rows) return

  let sent = 0, failed = 0, delivered = 0, read = 0, clicked = 0, orders = 0, revenue = 0
  for (const r of rows) {
    if (r.status === 'failed') { failed++ } else { sent++ }
    if (r.status === 'delivered' || r.status === 'read') delivered++
    if (r.status === 'read') read++
    if (r.clicked) clicked++
    if (r.order_id) { orders++; revenue += Number(r.order_total ?? 0) }
  }

  await supabase.from('campaigns').update({
    sent_count: sent,
    failed_count: failed,
    delivered_count: delivered,
    read_count: read,
    clicked_count: clicked,
    orders_count: orders,
    revenue,
  }).eq('id', campaignId)
}
