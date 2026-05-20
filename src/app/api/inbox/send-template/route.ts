import { NextResponse } from 'next/server'
import { getChatServerClient, getPublicServerClient } from '@/lib/chat/supabase-server'
import {
  sendOrderConfirmationTemplate,
  sendOrderDepositTemplate,
  sendOrderDepositHalfTemplate,
  sendOrderReviewTemplate,
  sendCartReminderTemplate,
  sendCartReminderFollowupTemplate,
  normalisePhone,
  getDefaultChannelId,
  getChannelCreds,
  type ChannelCreds,
} from '@/lib/whatsapp/client'
import {
  upsertCustomerByPhone,
  upsertConversation,
  recordMessage,
} from '@/lib/whatsapp/ingest'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/inbox/send-template
// Called by n8n (or any external automation) to send a WhatsApp template AND
// record it in the inbox so CS staff can see the outbound message.
//
// Body: {
//   phone: string
//   customer_name?: string
//   template: "order_confirmation" | "order_confirmation_deposit" | "order_review" | "cart_reminder" | "cart_reminder_followup"
//   params: { first_name?, order_name?, total?, customer_name?, items_summary?, checkout_url? }
//   order_context?: { ... }
//   channel_id?: string
//   language?: string
// }
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { phone, customer_name, template, params, order_context, language } = body as {
      phone: string
      customer_name?: string
      template: string
      params: Record<string, string>
      order_context?: Record<string, unknown>
      language?: string
    }

    if (!phone || !template) {
      return NextResponse.json(
        { success: false, error: 'phone and template are required' },
        { status: 400 },
      )
    }

    const normalised = normalisePhone(phone)
    if (!normalised) {
      return NextResponse.json(
        { success: false, error: 'invalid phone number' },
        { status: 400 },
      )
    }

    // Resolve channel
    const requestChannelId = (body as Record<string, unknown>).channel_id as string | undefined
    const waChannelId = requestChannelId || (await getDefaultChannelId())
    let creds: ChannelCreds | undefined
    if (waChannelId) {
      creds = await getChannelCreds(waChannelId)
    }

    // 1. Upsert customer + conversation
    const { id: customerId } = await upsertCustomerByPhone({
      phone: normalised,
      name: customer_name ?? null,
    })
    const { id: conversationId } = await upsertConversation(customerId, 'whatsapp', undefined, waChannelId)

    // 2. Send the template via WhatsApp Cloud API
    let externalId: string | null = null
    let sendError: string | null = null
    let displayContent = `[Template: ${template}]`
    let intentTag = template

    try {
      if (template === 'order_confirmation') {
        const p = params ?? {}
        const firstName = p.first_name ?? customer_name ?? 'Beautiful'
        const orderName = p.order_name || 'your order'
        const total = p.total || '—'
        const waRes = await sendOrderConfirmationTemplate(
          normalised, firstName, orderName, total,
          language ?? 'en', undefined, creds,
        )
        externalId = waRes.messages?.[0]?.id ?? null
        displayContent = [
          `Hi ${firstName}, thank you for your order ${orderName}! 🛍️`,
          '',
          `Your total is ${total}.`,
          '',
          'We\'ll get your order ready and notify you with updates. Thank you for shopping with Beauty Bar! 💜',
          '',
          '[ Choose Date ]  [ View Order ]',
        ].join('\n')
        intentTag = 'order_confirmation'
        if (order_context) {
          await storeOrderContext(conversationId, order_context)
        }
        // Save to orders table
        await upsertOrder(conversationId, normalised, customer_name ?? firstName, orderName, order_context)

      } else if (template === 'order_confirmation_deposit') {
        const p = params ?? {}
        const firstName = p.first_name ?? customer_name ?? 'Beautiful'
        const orderName = p.order_name || 'your order'
        const total = p.total || '—'
        const waRes = await sendOrderDepositTemplate(
          normalised, firstName, orderName, total,
          language ?? 'ar', undefined, creds,
        )
        externalId = waRes.messages?.[0]?.id ?? null
        displayContent = [
          `أهلاً ${firstName}، شكراً لطلبك ${orderName}! 🛍️`,
          '',
          `إجمالي طلبك ${total}.`,
          '',
          'هنجهزلك الأوردر وهنبعتلك التحديثات. شكراً إنك اخترتي بيوتي بار! 💜',
          '',
          'ديبوزت بسيط 200 جنيه (قيمة الشحن) فقط 🙂 وطبعا يتم خصمه بالكامل من إجمالي الطلب عند الاستلام ❤️ حضرتك جاهزه للاستلام امتى ؟',
          '',
          'تأكيدك عشان نجهز أوردرك في أسرع وقت 🎀',
          '',
          'اكونت انستا باي',
          'Arbi African international bank',
          '"1152244010010202" بـسم "Beauty Bar"',
          '',
          '[ اختار الميعاد ]  [ تفاصيل الطلب ]',
        ].join('\n')
        intentTag = 'order_confirmation_deposit'
        if (order_context) {
          await storeOrderContext(conversationId, order_context)
        }
        // Save to orders table
        await upsertOrder(conversationId, normalised, customer_name ?? firstName, orderName, order_context)

      } else if (template === 'order_confirmation_deposit_half') {
        const p = params ?? {}
        const firstName = p.first_name ?? customer_name ?? 'Beautiful'
        const orderName = p.order_name || 'your order'
        const total = p.total || '—'
        const depositAmount = p.deposit_amount || '—'
        const waRes = await sendOrderDepositHalfTemplate(
          normalised, firstName, orderName, total, depositAmount,
          language ?? 'ar', undefined, creds,
        )
        externalId = waRes.messages?.[0]?.id ?? null
        displayContent = [
          `أهلاً ${firstName}، شكراً لطلبك ${orderName}! 🛍️`,
          '',
          `إجمالي طلبك ${total}.`,
          '',
          'هنجهزلك الأوردر وهنبعتلك التحديثات. شكراً إنك اخترتي بيوتي بار! 💜',
          '',
          `عشان نأكد الأوردر ونجهزهولك، محتاجين ديبوزت ${depositAmount} جنيه (نص قيمة الطلب) 🙂`,
          'وطبعا يتم خصمه بالكامل من إجمالي الطلب عند الاستلام ❤️',
          '',
          'حضرتك جاهزه للاستلام امتى ؟',
          '',
          'تأكيدك عشان نجهز أوردرك في أسرع وقت 🎀',
          '',
          'اكونت انستا باي',
          'Arbi African international bank',
          '"1152244010010202" بـسم "Beauty Bar"',
          '',
          '[ اختار الميعاد ]  [ تفاصيل الطلب ]',
        ].join('\n')
        intentTag = 'order_confirmation_deposit_half'
        if (order_context) {
          await storeOrderContext(conversationId, order_context)
        }
        // Save to orders table
        await upsertOrder(conversationId, normalised, customer_name ?? firstName, orderName, order_context)

      } else if (template === 'order_review') {
        const p = params ?? {}
        const firstName = p.first_name ?? customer_name ?? 'there'
        const orderName = p.order_name || 'your order'
        const waRes = await sendOrderReviewTemplate(
          normalised, firstName, orderName,
          language ?? 'en', undefined, creds,
        )
        externalId = waRes.messages?.[0]?.id ?? null
        displayContent = [
          `Hi ${firstName}, thank you for your purchase!`,
          `Your order ${orderName} has been delivered.`,
          'We hope you love it!',
          '',
          'We\u2019d love to hear your feedback - it helps us improve and serve you better!',
          '[Leave a Review]',
        ].join('\n')
        intentTag = 'order_review'

      } else if (template === 'cart_reminder') {
        const p = params ?? {}
        const name = p.customer_name ?? customer_name ?? 'there'
        const items = p.items_summary || 'your items'
        const total = p.total || ''
        const checkoutUrl = p.checkout_url || ''
        const waRes = await sendCartReminderTemplate(
          normalised, name, items, total, checkoutUrl,
          language ?? 'en', undefined, creds,
        )
        externalId = waRes.messages?.[0]?.id ?? null
        displayContent = [
          `Hey ${name}, you left some lovely items in your checkout!`,
          items ? `Items: ${items}` : '',
          total ? `Order total: ${total}` : '',
          checkoutUrl ? `Complete your order: ${checkoutUrl}` : '',
          'Complete your order whenever you are ready!',
        ].filter(Boolean).join('\n')
        intentTag = 'cart_reminder'

      } else if (template === 'cart_reminder_followup') {
        const p = params ?? {}
        const name = p.customer_name ?? customer_name ?? 'there'
        const checkoutUrl = p.checkout_url || ''
        const waRes = await sendCartReminderFollowupTemplate(
          normalised, name, checkoutUrl,
          language ?? 'en', undefined, creds,
        )
        externalId = waRes.messages?.[0]?.id ?? null
        displayContent = [
          `Hey ${name}, your beautiful items are still waiting!`,
          '',
          'Here\u2019s 10% OFF your order!',
          'Use code *bundle10* at checkout \u2014 valid for 24 hours only!',
          '',
          'Don\u2019t miss out on your favorites!',
          checkoutUrl ? '[Complete Order]' : '',
        ].filter(Boolean).join('\n')
        intentTag = 'cart_reminder_followup'

      } else {
        displayContent = `[Template: ${template}] ${JSON.stringify(params)}`
        return NextResponse.json(
          { success: false, error: `unsupported template: ${template}` },
          { status: 400 },
        )
      }
    } catch (e) {
      sendError = e instanceof Error ? e.message : String(e)
    }

    // 3. Record in the inbox so CS staff can see it
    const msg = await recordMessage({
      conversationId,
      customerId,
      role: 'agent',
      content: displayContent,
      externalMessageId: externalId,
      wasSent: !sendError,
      intent: intentTag,
    })

    // Campaign attribution: if this is an order template, check if this phone
    // received a campaign message in the last 7 days and attribute the order
    let attributed = false
    if (
      !sendError &&
      order_context &&
      ['order_confirmation', 'order_confirmation_deposit', 'order_confirmation_deposit_half'].includes(intentTag)
    ) {
      try {
        const attrOrderId = (order_context.order_id as string) || ''
        const attrOrderName = (order_context.order_name as string) || params?.order_name || ''
        const attrTotal = Number(order_context.total_price ?? params?.total ?? 0)
        const attrName = customer_name || params?.first_name || ''
        attributed = await attributeOrderToCampaign(
          normalised, attrOrderId, attrOrderName, attrTotal, attrName,
        )
      } catch (e) {
        console.error('[send-template] campaign attribution error:', e)
      }
    }

    return NextResponse.json({
      success: !sendError,
      message_id: msg.id,
      conversation_id: conversationId,
      customer_id: customerId,
      customer_phone: normalised,
      external_id: externalId,
      attributed,
      error: sendError ?? undefined,
    })
  } catch (err) {
    console.error('[inbox/send-template]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}

// Store Shopify order data on the conversation so stages.ts can retrieve it
async function storeOrderContext(conversationId: string, orderCtx: Record<string, unknown>) {
  const supabase = getChatServerClient()
  const { data: conv } = await supabase
    .from('conversations')
    .select('summary')
    .eq('id', conversationId)
    .maybeSingle()

  let blob: Record<string, unknown> = {}
  if (conv?.summary) {
    try {
      const match = conv.summary.match(/\[\[stage_state:(.+?)\]\]/)
      if (match) blob = JSON.parse(match[1])
    } catch { /* ignore */ }
  }
  blob.order_context = orderCtx
  const encoded = `[[stage_state:${JSON.stringify(blob)}]]`
  const clean = (conv?.summary ?? '').replace(/\[\[stage_state:.*?\]\]/, '').trim()
  await supabase
    .from('conversations')
    .update({ summary: clean ? `${clean}\n${encoded}` : encoded })
    .eq('id', conversationId)
}

// Campaign attribution: find the most recent campaign message sent to this phone
// within the last 7 days and update it with order details
async function attributeOrderToCampaign(
  phone: string,
  orderId: string,
  orderName: string,
  orderTotal: number,
  customerName: string,
): Promise<boolean> {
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

  if (!cmRow) return false

  const now = new Date().toISOString()
  await supabase.from('campaign_messages').update({
    order_id: String(orderId),
    order_name: orderName || null,
    order_total: Number(orderTotal) || 0,
    ordered_at: now,
    customer_name: customerName || null,
  }).eq('id', cmRow.id)

  // Refresh cached counts on the campaigns table
  const { data: rows } = await supabase
    .from('campaign_messages')
    .select('status, clicked, order_id, order_total')
    .eq('campaign_id', cmRow.campaign_id)

  if (rows) {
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
    }).eq('id', cmRow.campaign_id)
  }

  console.log(`[campaign attribution] order ${orderName} attributed to campaign ${cmRow.campaign_id} for phone ${phone}`)
  return true
}

// Insert/upsert order into bb_whatsapp_orders so it appears in the Orders tab
async function upsertOrder(
  conversationId: string,
  phone: string,
  customerName: string,
  orderName: string,
  orderContext?: Record<string, unknown>,
) {
  try {
    const supabase = getChatServerClient()
    const orderId = orderContext?.order_id as string | undefined
    const lineItems = orderContext?.line_items as Array<{ name: string; quantity: number }> | undefined
    const deliveryLocation = orderContext?.delivery_location as string | undefined

    await supabase
      .from('bb_whatsapp_orders')
      .upsert(
        {
          order_id: orderId ?? null,
          order_name: orderName,
          customer_phone: phone,
          customer_name: customerName,
          conversation_id: conversationId,
          status: 'confirmed',
          delivery_location: deliveryLocation ?? null,
        },
        { onConflict: 'conversation_id' },
      )
  } catch (e) {
    console.error('[send-template] failed to upsert order:', e)
  }
}
