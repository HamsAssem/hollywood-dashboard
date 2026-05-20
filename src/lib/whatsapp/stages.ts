// Ports the n8n "Stage Router" from BB — Telegram Support Bridge into code.
// When a customer message arrives in WhatsApp, this decides whether any
// automated reply (order details, date picker, time picker, ask for
// location, final thank-you) should fire. Everything here happens INSIDE
// the 24h service window, so no template approvals are needed.

import { sendText, sendInteractiveList, normalisePhone } from './client'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export interface StageInput {
  fromPhone: string
  body: string | null
  interactiveId?: string | null // when customer taps a list row
  customerId: string
  conversationId: string
  orderContext?: {
    name?: string
    created_at?: string
    total_price?: string | number
    currency?: string
    fulfillment_status?: string | null
    line_items?: Array<{ name: string; quantity: number }>
    order_status_url?: string
  }
}

export type StageResult =
  | { action: 'none' }
  | { action: 'view_order'; externalId: string }
  | { action: 'date_picker'; externalId: string }
  | { action: 'time_picker'; externalId: string; pickedDate: string }
  | { action: 'ask_location'; externalId: string; pickedTime: string }
  | { action: 'thank_you'; externalId: string }

const WEEKDAY_LONG = { weekday: 'long', day: 'numeric', month: 'long' } as const
const TIME_SLOTS = [
  { id: 'time_9am', title: '⏰ 9:00 AM - 11:00 AM' },
  { id: 'time_12pm', title: '⏰ 12:00 PM - 2:00 PM' },
  { id: 'time_3pm', title: '⏰ 3:00 PM - 5:00 PM' },
  { id: 'time_6pm', title: '⏰ 6:00 PM - 8:00 PM' },
]

function nextDeliveryDates(count = 8, skipDay = 5): { id: string; title: string }[] {
  const out: { id: string; title: string }[] = []
  let d = new Date()
  let i = 0
  while (out.length < count && i < 30) {
    d = new Date(d.getTime() + 86_400_000)
    if (d.getDay() !== skipDay) {
      out.push({
        id: `date_${out.length}`,
        title: `📅 ${d.toLocaleDateString('en-GB', WEEKDAY_LONG)}`,
      })
    }
    i++
  }
  return out
}

export async function routeStage(input: StageInput): Promise<StageResult> {
  const phone = normalisePhone(input.fromPhone)
  const trimmed = (input.body ?? '').trim()
  const interactiveId = input.interactiveId ?? null

  // ---- View Order ------------------------------------------------------
  if (trimmed === 'View Order' || interactiveId === 'view_order') {
    // Try input.orderContext first, then fall back to stored context in conversation
    const o = input.orderContext ?? (await loadOrderContext(input.conversationId))
    const body = o
      ? [
          '📦 Order Details',
          '',
          `🔖 Order: ${o.name ?? '—'}`,
          `📅 Date: ${
            o.created_at
              ? new Date(o.created_at).toLocaleDateString('en-GB')
              : '—'
          }`,
          `💰 Total: ${o.total_price ?? '—'} ${o.currency ?? ''}`.trim(),
          `📋 Status: ${o.fulfillment_status ?? 'Unfulfilled'}`,
          '',
          '🛍️ Items:',
          ...(o.line_items?.map((i: { name: string; quantity: number }) => `• ${i.name} x${i.quantity}`) ?? []),
          '',
          ...(o.order_status_url ? [`🔗 Track order:\n${o.order_status_url}`] : []),
        ].join('\n')
      : 'Your order details will appear here shortly.'
    const res = await sendText(phone, body)
    return { action: 'view_order', externalId: res.messages?.[0]?.id ?? '' }
  }

  // ---- Choose Date (picker) --------------------------------------------
  if (trimmed === 'Choose Date' || interactiveId === 'choose_date') {
    const rows = nextDeliveryDates()
    const res = await sendInteractiveList(
      phone,
      'Please choose your preferred delivery date:',
      'Select date',
      [{ title: 'Available dates', rows }],
    )
    return { action: 'date_picker', externalId: res.messages?.[0]?.id ?? '' }
  }

  // ---- Date selected → show Time picker --------------------------------
  const dateSelected =
    trimmed.startsWith('📅') ||
    (interactiveId?.startsWith('date_') ?? false)
  if (dateSelected) {
    const pickedDate = trimmed || (interactiveId ?? '')
    await setConversationAttr(input.conversationId, 'picked_date', pickedDate)
    // Update order status in bb_whatsapp_orders
    await updateOrderStatus(input.conversationId, { delivery_date: pickedDate, status: 'date_selected' })
    const res = await sendInteractiveList(
      phone,
      'Please choose your preferred delivery time:',
      'Select time',
      [{ title: 'Available slots', rows: TIME_SLOTS }],
    )
    return {
      action: 'time_picker',
      externalId: res.messages?.[0]?.id ?? '',
      pickedDate,
    }
  }

  // ---- Time selected → ask for location --------------------------------
  const timeSelected =
    trimmed.startsWith('⏰') ||
    (interactiveId?.startsWith('time_') ?? false)
  if (timeSelected) {
    const pickedTime = trimmed || (interactiveId ?? '')
    await setConversationAttr(input.conversationId, 'picked_time', pickedTime)
    // Update order status in bb_whatsapp_orders
    await updateOrderStatus(input.conversationId, { delivery_time: pickedTime, status: 'time_selected' })
    const res = await sendText(
      phone,
      [
        'Perfect! Now please share your delivery location 📍',
        '',
        'You can either:',
        '- Type your full address as text, OR',
        '- Share your Google Maps location link',
      ].join('\n'),
    )
    return {
      action: 'ask_location',
      externalId: res.messages?.[0]?.id ?? '',
      pickedTime,
    }
  }

  // ---- Location received (heuristic: long text or a Google Maps URL) ---
  // Only fire this once per conversation, and only if we already asked.
  if (
    (trimmed.includes('maps.google') ||
      trimmed.includes('goo.gl/maps') ||
      trimmed.length > 20) &&
    (await conversationHasAttr(input.conversationId, 'picked_time')) &&
    !(await conversationHasAttr(input.conversationId, 'location_captured'))
  ) {
    await setConversationAttr(input.conversationId, 'location_captured', trimmed)
    // Update order status in bb_whatsapp_orders
    await updateOrderStatus(input.conversationId, { delivery_location: trimmed, status: 'completed' })
    const res = await sendText(
      phone,
      [
        'All set! 🎉',
        '',
        'Your order has been confirmed and your delivery has been scheduled.',
        '',
        'Our team will arrive at your location on time. We will contact you shortly before arrival!',
        '',
        'Thank you for ordering with Beauty Bar! 💄',
      ].join('\n'),
    )
    return { action: 'thank_you', externalId: res.messages?.[0]?.id ?? '' }
  }

  return { action: 'none' }
}

async function setConversationAttr(conversationId: string, key: string, value: string) {
  const supabase = getChatServerClient()
  const { data: conv } = await supabase
    .from('conversations')
    .select('summary')
    .eq('id', conversationId)
    .maybeSingle()
  // We stash stage state in the summary field as a compact JSON blob with a
  // marker, so we don't need a new column.
  let blob: Record<string, string> = {}
  if (conv?.summary) {
    try {
      const match = conv.summary.match(/\[\[stage_state:(.+?)\]\]/)
      if (match) blob = JSON.parse(match[1])
    } catch {
      /* ignore */
    }
  }
  blob[key] = value
  const encoded = `[[stage_state:${JSON.stringify(blob)}]]`
  const clean = (conv?.summary ?? '').replace(/\[\[stage_state:.*?\]\]/, '').trim()
  await supabase
    .from('conversations')
    .update({ summary: clean ? `${clean}\n${encoded}` : encoded })
    .eq('id', conversationId)
}

async function conversationHasAttr(conversationId: string, key: string): Promise<boolean> {
  const supabase = getChatServerClient()
  const { data } = await supabase
    .from('conversations')
    .select('summary')
    .eq('id', conversationId)
    .maybeSingle()
  if (!data?.summary) return false
  const match = data.summary.match(/\[\[stage_state:(.+?)\]\]/)
  if (!match) return false
  try {
    const blob = JSON.parse(match[1]) as Record<string, string>
    return Boolean(blob[key])
  } catch {
    return false
  }
}

// Update order status in bb_whatsapp_orders (replaces the n8n HTTP Request nodes)
async function updateOrderStatus(
  conversationId: string,
  updates: { delivery_date?: string; delivery_time?: string; delivery_location?: string; status?: string },
) {
  try {
    const supabase = getChatServerClient()
    await supabase
      .from('bb_whatsapp_orders')
      .update(updates)
      .eq('conversation_id', conversationId)
  } catch (e) {
    console.error('[stages] failed to update order status:', e)
  }
}

// Load order context stored by send-template when Shopify order was confirmed
async function loadOrderContext(conversationId: string): Promise<StageInput['orderContext'] | null> {
  const supabase = getChatServerClient()
  const { data } = await supabase
    .from('conversations')
    .select('summary')
    .eq('id', conversationId)
    .maybeSingle()
  if (!data?.summary) return null
  const match = data.summary.match(/\[\[stage_state:(.+?)\]\]/)
  if (!match) return null
  try {
    const blob = JSON.parse(match[1]) as Record<string, unknown>
    return (blob.order_context as StageInput['orderContext']) ?? null
  } catch {
    return null
  }
}
