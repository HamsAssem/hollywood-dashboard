import { NextResponse } from 'next/server'
import {
  sendText,
  sendInteractiveList,
  sendInteractiveButtons,
  normalisePhone,
  getChannelCreds,
  type ChannelCreds,
} from '@/lib/whatsapp/client'
import {
  upsertCustomerByPhone,
  upsertConversation,
  recordMessage,
} from '@/lib/whatsapp/ingest'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/inbox/wa-send
// Generic WhatsApp send endpoint for n8n (or any automation).
// Sends a WhatsApp message AND records it in the inbox.
//
// Body: {
//   phone: string                 — customer phone (normalised automatically)
//   customer_name?: string        — optional, used to upsert customer profile
//   type: "text" | "interactive_list" | "interactive_buttons"
//   text?: string                 — body text (required for type=text)
//   body_text?: string            — body text for interactive messages
//   header_text?: string          — optional header for interactive
//   footer_text?: string          — optional footer for interactive
//   button_text?: string          — list button label (for interactive_list)
//   sections?: Array<{ title: string; rows: Array<{ id: string; title: string; description?: string }> }>
//   buttons?: Array<{ id: string; title: string }>
//   display_content?: string      — what to show in the inbox (defaults to text/body_text)
// }
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      phone,
      customer_name,
      type = 'text',
      text,
      body_text,
      header_text,
      footer_text,
      button_text,
      sections,
      buttons,
      display_content,
    } = body as {
      phone: string
      customer_name?: string
      type?: 'text' | 'interactive_list' | 'interactive_buttons' | 'date_picker' | 'time_picker' | 'view_order'
      text?: string
      body_text?: string
      header_text?: string
      footer_text?: string
      button_text?: string
      sections?: Array<{ title: string; rows: Array<{ id: string; title: string; description?: string }> }>
      buttons?: Array<{ id: string; title: string }>
      display_content?: string
      conversation_id?: string
    }

    if (!phone) {
      return NextResponse.json({ success: false, error: 'phone is required' }, { status: 400 })
    }

    const normalised = normalisePhone(phone)
    if (!normalised) {
      return NextResponse.json({ success: false, error: 'invalid phone' }, { status: 400 })
    }

    // Resolve channel credentials if a conversation_id is provided
    // (the conversation already knows which channel it belongs to)
    let creds: ChannelCreds | undefined
    const convIdFromBody = body.conversation_id as string | undefined
    if (convIdFromBody) {
      const supabase = getChatServerClient()
      const { data: convRow } = await supabase
        .from('conversations')
        .select('wa_channel_id')
        .eq('id', convIdFromBody)
        .maybeSingle()
      if (convRow?.wa_channel_id) {
        creds = await getChannelCreds(convRow.wa_channel_id)
      }
    }

    // Upsert customer + conversation
    const { id: customerId } = await upsertCustomerByPhone({
      phone: normalised,
      name: customer_name ?? null,
    })
    const { id: conversationId } = await upsertConversation(customerId, 'whatsapp')

    let externalId: string | null = null
    let sendError: string | null = null
    let inboxContent = display_content ?? text ?? body_text ?? '[message]'

    try {
      if (type === 'text') {
        const msg = text ?? body_text ?? ''
        if (!msg) {
          return NextResponse.json({ success: false, error: 'text is required' }, { status: 400 })
        }
        const res = await sendText(normalised, msg, undefined, creds)
        externalId = res.messages?.[0]?.id ?? null
        inboxContent = display_content ?? msg
      } else if (type === 'interactive_list') {
        if (!sections || !button_text) {
          return NextResponse.json(
            { success: false, error: 'sections and button_text required for interactive_list' },
            { status: 400 },
          )
        }
        const res = await sendInteractiveList(
          normalised,
          body_text ?? '',
          button_text,
          sections,
          header_text,
          footer_text,
          undefined,
          creds,
        )
        externalId = res.messages?.[0]?.id ?? null
        inboxContent = display_content ?? `(interactive list: ${body_text ?? ''})`
      } else if (type === 'interactive_buttons') {
        if (!buttons) {
          return NextResponse.json(
            { success: false, error: 'buttons required for interactive_buttons' },
            { status: 400 },
          )
        }
        const res = await sendInteractiveButtons(
          normalised,
          body_text ?? '',
          buttons,
          header_text,
          footer_text,
          undefined,
          creds,
        )
        externalId = res.messages?.[0]?.id ?? null
        inboxContent = display_content ?? `(interactive buttons: ${body_text ?? ''})`
      } else if (type === 'date_picker') {
        // Generate next 5 delivery dates (skip Fridays) server-side.
        // If the order is placed before noon Cairo time, include today.
        const cairoNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Cairo' }))
        const cairoHour = cairoNow.getHours()
        const rows: Array<{ id: string; title: string }> = []
        // Start from today if before noon, otherwise start from tomorrow
        let d = new Date(cairoNow)
        if (cairoHour >= 12) d = new Date(d.getTime() + 86_400_000)
        let count = 0
        while (count < 5) {
          if (d.getDay() !== 5) { // skip Friday
            rows.push({
              id: `date_${count}`,
              // Short format with 📅 prefix to stay within WhatsApp 24-char title limit
              // n8n Stage Router matches date_selected by "📅" prefix
              title: `\u{1F4C5} ${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`,
            })
            count++
          }
          d = new Date(d.getTime() + 86_400_000)
        }
        const res = await sendInteractiveList(
          normalised,
          body_text || 'Please choose your preferred delivery date:',
          'Select date',
          [{ title: 'Available dates', rows }],
          undefined,
          undefined,
          undefined,
          creds,
        )
        externalId = res.messages?.[0]?.id ?? null
        inboxContent = display_content ?? '(auto: date picker)'
      } else if (type === 'time_picker') {
        // Fixed time slots — n8n Stage Router matches time_selected by "⏰" prefix
        const timeRows = [
          { id: 'time_11am', title: '\u23F0 11:00 AM - 3:00 PM' },
          { id: 'time_3pm', title: '\u23F0 3:00 PM - 7:00 PM' },
          { id: 'time_7pm', title: '\u23F0 7:00 PM - 11:00 PM' },
        ]
        const res = await sendInteractiveList(
          normalised,
          body_text || 'Please choose your preferred delivery time:',
          'Select time',
          [{ title: 'Available slots', rows: timeRows }],
          undefined,
          undefined,
          undefined,
          creds,
        )
        externalId = res.messages?.[0]?.id ?? null
        inboxContent = display_content ?? '(auto: time picker)'
      } else if (type === 'view_order') {
        // Read stored order_context from conversation summary blob
        // This avoids calling Shopify API entirely — all data was stored at order_confirmation time
        const convId = body.conversation_id
        if (!convId) {
          return NextResponse.json(
            { success: false, error: 'conversation_id required for view_order' },
            { status: 400 },
          )
        }
        const supabase = getChatServerClient()
        const { data: convRow } = await supabase
          .from('conversations')
          .select('summary')
          .eq('id', convId)
          .maybeSingle()

        let orderCtx: Record<string, unknown> = {}
        if (convRow?.summary) {
          try {
            const m = convRow.summary.match(/\[\[stage_state:(.+?)\]\]/)
            if (m) {
              const blob = JSON.parse(m[1])
              orderCtx = blob.order_context ?? {}
            }
          } catch { /* ignore */ }
        }

        const orderName = String(orderCtx.name || 'N/A')
        const totalPrice = String(orderCtx.total_price || 'N/A')
        const currency = String(orderCtx.currency || 'EGP')
        const fulfillment = String(orderCtx.fulfillment_status || 'unfulfilled')
        const statusUrl = String(orderCtx.order_status_url || '')
        const lineItems = (orderCtx.line_items as Array<{ name: string; quantity: number }>) || []

        const itemLines = lineItems.length > 0
          ? lineItems.map((li) => `• ${li.name} × ${li.quantity}`).join('\n')
          : '(no items)'

        const orderMsg = [
          `📦 *Order ${orderName}*`,
          '',
          `*Items:*`,
          itemLines,
          '',
          `*Total:* ${totalPrice} ${currency}`,
          `*Status:* ${fulfillment}`,
          ...(statusUrl ? ['', `Track your order: ${statusUrl}`] : []),
        ].join('\n')

        const res = await sendText(normalised, orderMsg, undefined, creds)
        externalId = res.messages?.[0]?.id ?? null
        inboxContent = display_content ?? `(auto: view order ${orderName})`
      } else {
        return NextResponse.json(
          { success: false, error: `unsupported message type: ${type}` },
          { status: 400 },
        )
      }
    } catch (e) {
      sendError = e instanceof Error ? e.message : String(e)
    }

    // Record in inbox — only mark as sent if we actually got an external ID back
    const msg = await recordMessage({
      conversationId,
      customerId,
      role: 'agent',
      content: inboxContent,
      externalMessageId: externalId,
      wasSent: !sendError && !!externalId,
    })

    return NextResponse.json({
      success: !sendError,
      message_id: msg.id,
      conversation_id: conversationId,
      customer_id: customerId,
      external_id: externalId,
      error: sendError ?? undefined,
    })
  } catch (err) {
    console.error('[inbox/wa-send]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
