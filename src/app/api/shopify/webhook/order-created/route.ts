import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { sendOrderConfirmationTemplate, normalisePhone } from '@/lib/whatsapp/client'
import {
  upsertCustomerByPhone,
  upsertConversation,
  recordMessage,
} from '@/lib/whatsapp/ingest'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/shopify/webhook/order-created
//
// Replaces the n8n "Shopify - New Order → Chatwoot → Send template" path.
// Shopify calls this endpoint on every new order; we fire the
// Meta-approved "order_confirmation" template directly and drop a row into
// chat.conversations + chat.messages so the thread lights up in the Inbox.
//
// Security: Shopify signs the body with X-Shopify-Hmac-Sha256 using the
// app's API secret (SHOPIFY_API_SECRET). We verify every call.
export async function POST(req: Request) {
  const raw = await req.text()
  const signature = req.headers.get('x-shopify-hmac-sha256')
  if (!verifyShopifyHmac(raw, signature)) {
    return new NextResponse('bad signature', { status: 401 })
  }

  let order: ShopifyOrder
  try {
    order = JSON.parse(raw)
  } catch {
    return new NextResponse('bad json', { status: 400 })
  }

  try {
    const phone = normalisePhone(
      order.customer?.phone ||
        order.billing_address?.phone ||
        order.shipping_address?.phone ||
        '',
    )
    if (!phone) {
      return NextResponse.json({
        success: false,
        skipped: 'no phone on order',
        order_id: order.id,
      })
    }

    const firstName =
      order.customer?.first_name ||
      order.billing_address?.first_name ||
      order.shipping_address?.first_name ||
      'there'
    const fullName =
      [order.customer?.first_name, order.customer?.last_name]
        .filter(Boolean)
        .join(' ')
        .trim() || null

    const { id: customerId } = await upsertCustomerByPhone({
      phone,
      name: fullName,
      email: order.customer?.email ?? order.email ?? null,
    })
    const { id: conversationId } = await upsertConversation(customerId, 'whatsapp')

    const total = `${order.total_price} ${order.currency}`
    const waRes = await sendOrderConfirmationTemplate(
      phone,
      firstName,
      order.name ?? `#${order.order_number ?? order.id}`,
      total,
      'en',
    )
    const externalId = waRes.messages?.[0]?.id ?? null

    const summary = `📨 Order confirmation sent — ${order.name} • ${total}`
    await recordMessage({
      conversationId,
      customerId,
      role: 'agent',
      content: summary,
      externalMessageId: externalId,
      wasSent: true,
      reviewedAt: new Date().toISOString(),
      intent: 'order_confirmation',
    })

    // ─── Campaign order attribution ─────────────────────────────────────
    // If this customer received a campaign message in the last 7 days,
    // attribute this order + revenue to that campaign.
    try {
      const { getPublicServerClient } = await import('@/lib/chat/supabase-server')
      const pubSupabase = getPublicServerClient()
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const { data: cmRow } = await pubSupabase
        .from('campaign_messages')
        .select('id, campaign_id')
        .eq('phone', phone)
        .gte('created_at', sevenDaysAgo)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (cmRow) {
        const orderTotal = parseFloat(order.total_price) || 0
        const orderName = order.name ?? `#${order.order_number ?? order.id}`

        // Mark this recipient as having ordered
        await pubSupabase.from('campaign_messages').update({
          order_id: String(order.id),
          order_name: orderName,
          order_total: orderTotal,
          ordered_at: new Date().toISOString(),
        }).eq('id', cmRow.id)

        // Increment orders_count and revenue on the campaign
        const { data: camp } = await pubSupabase
          .from('campaigns')
          .select('orders_count, revenue')
          .eq('id', cmRow.campaign_id)
          .single()
        if (camp) {
          await pubSupabase.from('campaigns').update({
            orders_count: (camp.orders_count ?? 0) + 1,
            revenue: parseFloat(String(camp.revenue ?? 0)) + orderTotal,
          }).eq('id', cmRow.campaign_id)
        }
        console.log(`[campaign order attribution] order ${orderName} (${order.total_price} ${order.currency}) attributed to campaign ${cmRow.campaign_id}`)
      }
    } catch (e) {
      console.error('[campaign order attribution]', e)
    }

    return NextResponse.json({
      success: true,
      conversation_id: conversationId,
      external_id: externalId,
    })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}

function verifyShopifyHmac(raw: string, signature: string | null): boolean {
  const secret = process.env.SHOPIFY_API_SECRET
  if (!secret) return true // dev-mode skip, only if unset
  if (!signature) return false
  const computed = crypto.createHmac('sha256', secret).update(raw, 'utf8').digest('base64')
  try {
    return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature))
  } catch {
    return false
  }
}

// ---- Shopify order payload (minimal fields we actually use) -------------
interface ShopifyAddress {
  first_name?: string
  last_name?: string
  phone?: string
}
interface ShopifyCustomer {
  first_name?: string
  last_name?: string
  phone?: string
  email?: string
}
interface ShopifyOrder {
  id: number | string
  name?: string
  order_number?: number
  email?: string
  total_price: string
  currency: string
  customer?: ShopifyCustomer
  billing_address?: ShopifyAddress
  shipping_address?: ShopifyAddress
}
