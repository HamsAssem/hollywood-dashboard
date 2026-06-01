import { NextResponse } from 'next/server'
import {
  verifyWebhookSignature,
  webhookVerifyToken,
  markRead,
} from '@/lib/whatsapp/client'
import {
  upsertCustomerByPhone,
  upsertConversation,
  recordMessage,
} from '@/lib/whatsapp/ingest'
// routeStage replaced by n8n forwarding — order flow handled by n8n Stage Router

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// ===========================================================================
// Meta webhook verification (GET)
// Meta hits this with ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...
// We echo the challenge only if the token matches what's in our env.
// ===========================================================================
export async function GET(req: Request) {
  const url = new URL(req.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token')
  const challenge = url.searchParams.get('hub.challenge')

  if (mode === 'subscribe' && token === webhookVerifyToken()) {
    return new NextResponse(challenge ?? '', { status: 200 })
  }
  return new NextResponse('forbidden', { status: 403 })
}

// ===========================================================================
// Inbound messages + delivery statuses (POST)
// Meta sends entry[].changes[].value.{messages, statuses, contacts}
// We normalise each, upsert customer + conversation, insert message row,
// optionally fire stage automations (date picker, etc.), and always ACK 200.
// ===========================================================================
interface MetaContact {
  profile?: { name?: string }
  wa_id: string
}

interface MetaInteractive {
  type: 'list_reply' | 'button_reply'
  list_reply?: { id: string; title: string; description?: string }
  button_reply?: { id: string; title: string }
}

interface MetaMessage {
  id: string
  from: string
  timestamp: string
  type:
    | 'text'
    | 'image'
    | 'audio'
    | 'video'
    | 'document'
    | 'location'
    | 'interactive'
    | 'button'
    | 'sticker'
    | 'reaction'
    | 'contacts'
    | 'order'
  text?: { body: string }
  image?: { id: string; mime_type?: string; caption?: string }
  audio?: { id: string; mime_type?: string }
  video?: { id: string; mime_type?: string }
  document?: { id: string; filename?: string }
  sticker?: { id: string; mime_type?: string; animated?: boolean }
  reaction?: { message_id: string; emoji: string }
  location?: { latitude: number; longitude: number; name?: string; address?: string }
  interactive?: MetaInteractive
  button?: { text: string; payload: string }
  context?: { id: string; from: string }
}

interface MetaStatus {
  id: string
  recipient_id: string
  status: 'sent' | 'delivered' | 'read' | 'failed'
  timestamp: string
  errors?: Array<{ title: string; message: string }>
}

interface MetaChange {
  value: {
    messaging_product: 'whatsapp'
    metadata: { display_phone_number: string; phone_number_id: string }
    contacts?: MetaContact[]
    messages?: MetaMessage[]
    statuses?: MetaStatus[]
  }
  field: 'messages'
}

interface MetaWebhookPayload {
  object: 'whatsapp_business_account'
  entry: Array<{ id: string; changes: MetaChange[] }>
}

export async function POST(req: Request) {
  const raw = await req.text()
  const sig = req.headers.get('x-hub-signature-256')
  if (!verifyWebhookSignature(raw, sig)) {
    return new NextResponse('bad signature', { status: 401 })
  }

  let payload: MetaWebhookPayload
  try {
    payload = JSON.parse(raw)
  } catch {
    return new NextResponse('bad json', { status: 400 })
  }

  // Process BEFORE returning — on Vercel, queueMicrotask/setTimeout get killed
  // after the response is sent. Meta allows ~5s before retry, which is plenty
  // for our Supabase + n8n forwarding calls.
  await processPayload(payload).catch((e) => console.error('[wa webhook]', e))

  return NextResponse.json({ received: true })
}

async function processPayload(payload: MetaWebhookPayload) {
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value
      // Meta tells us which phone number received this message
      const receivingPhoneNumberId = value.metadata?.phone_number_id ?? null
      const contactsByWaId = new Map<string, MetaContact>()
      for (const c of value.contacts ?? []) contactsByWaId.set(c.wa_id, c)

      for (const msg of value.messages ?? []) {
        await handleInboundMessage(msg, contactsByWaId.get(msg.from), receivingPhoneNumberId)
      }
      for (const st of value.statuses ?? []) {
        await handleStatus(st)
      }
    }
  }
}

async function handleInboundMessage(msg: MetaMessage, contact: MetaContact | undefined, receivingPhoneNumberId: string | null) {
  const phone = msg.from
  const name = contact?.profile?.name ?? null

  // Resolve the wa_channel from the receiving phone number ID
  let waChannelId: string | undefined
  let channelCreds: import('@/lib/whatsapp/client').ChannelCreds | undefined
  if (receivingPhoneNumberId) {
    const { getChannelByPhoneNumberId } = await import('@/lib/whatsapp/client')
    const channel = await getChannelByPhoneNumberId(receivingPhoneNumberId)
    if (channel) {
      waChannelId = channel.id
      channelCreds = {
        phoneNumberId: channel.phone_number_id,
        accessToken: channel.access_token ?? undefined,
      }
    }
  }

  const { id: customerId } = await upsertCustomerByPhone({ phone, name })
  const { id: conversationId } = await upsertConversation(customerId, 'whatsapp', undefined, waChannelId)

  const body = normaliseBody(msg)
  const interactiveId =
    msg.interactive?.list_reply?.id ??
    msg.interactive?.button_reply?.id ??
    msg.button?.payload ??
    null
  const mediaUrls = collectMediaIds(msg)
  const mediaType = detectMediaType(msg)

  await recordMessage({
    conversationId,
    customerId,
    role: 'customer',
    content: body,
    mediaUrls,
    mediaType,
    externalMessageId: msg.id,
  })

  // ─── Forward order-flow messages to n8n Stage Router ─────────────────────
  // This runs BEFORE bot_paused / chatbot kill switch checks because the
  // order confirmation flow must always work regardless of chatbot state.
  const supabase = (await import('@/lib/chat/supabase-server')).getChatServerClient()

  const isOrderFlowInteractive = interactiveId && (
    interactiveId.startsWith('date_') || interactiveId.startsWith('time_') ||
    interactiveId === 'view_order' || interactiveId === 'choose_date' || interactiveId === 'choose_time'
  )
  const isLocationMsg = msg.type === 'location'
  // Check if this conversation has an active order flow (picked_time means we asked for location)
  let isOrderFlowText = false
  if (!isOrderFlowInteractive && !isLocationMsg && body && body.length > 20) {
    const { data: convCheck } = await supabase
      .from('conversations')
      .select('summary')
      .eq('id', conversationId)
      .maybeSingle()
    if (convCheck?.summary?.includes('"picked_time"') && !convCheck.summary.includes('"location_captured"')) {
      isOrderFlowText = true
    }
  }

  // ─── Campaign click attribution ──────────────────────────────────────────
  // If the customer clicked a button, check if they received a campaign
  // message recently (within 7 days) and mark it as clicked.
  if (interactiveId || msg.type === 'button') {
    try {
      const { getPublicServerClient } = await import('@/lib/chat/supabase-server')
      const pubSupabase = getPublicServerClient()
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const { data: cmRow } = await pubSupabase
        .from('campaign_messages')
        .select('id, campaign_id, clicked')
        .eq('phone', phone)
        .gte('created_at', sevenDaysAgo)
        .eq('clicked', false)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (cmRow) {
        const clickPayload = interactiveId ?? msg.button?.payload ?? null
        await pubSupabase.from('campaign_messages').update({
          clicked: true,
          click_payload: clickPayload,
          clicked_at: new Date().toISOString(),
        }).eq('id', cmRow.id)
        await refreshCampaignCounts(cmRow.campaign_id)
      }
    } catch (e) {
      console.error('[campaign click attribution]', e)
    }
  }

  if (isOrderFlowInteractive || isLocationMsg || isOrderFlowText) {
    try {
      // Build Chatwoot-compatible payload for n8n
      const n8nPayload: Record<string, unknown> = {
        content: body ?? '',
        content_type: isLocationMsg ? 'location' : 'text',
        message_type: 'incoming',
        conversation: {
          id: conversationId,
          wa_channel_id: waChannelId ?? null,
          meta: {
            sender: {
              phone_number: `+${phone}`,
              name: name ?? '',
            },
          },
        },
      }
      // Add content_attributes for interactive messages
      if (interactiveId) {
        (n8nPayload as Record<string, unknown>).content_attributes = {
          item: {
            id: interactiveId,
            title: body ?? interactiveId,
          },
        }
      }

      const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || 'https://n8n.srv1155688.hstgr.cloud/webhook/chatwoot-main'
      await fetch(N8N_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(n8nPayload),
      }).catch((e) => console.error('[n8n forward]', e))

      try { await markRead(msg.id, undefined, channelCreds) } catch { /* noop */ }
      return
    } catch (e) {
      console.error('[n8n forward]', e)
    }
  }

  // Check if bot is paused for this conversation — skip chatbot if so
  const { data: convRow } = await supabase
    .from('conversations')
    .select('bot_paused')
    .eq('id', conversationId)
    .single()
  if (convRow?.bot_paused) {
    console.log(`[wa webhook] bot paused for conversation ${conversationId}, skipping automations`)
    try { await markRead(msg.id, undefined, channelCreds) } catch { /* noop */ }
    return
  }

  // ─── Global chatbot kill switch ─────────────────────────────────────────
  const { data: chatbotSetting } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'chatbot_enabled')
    .maybeSingle()
  const chatbotEnabled = chatbotSetting?.value === 'true'
  if (!chatbotEnabled) {
    console.log('[wa webhook] chatbot globally disabled, skipping')
    try { await markRead(msg.id, undefined, channelCreds) } catch { /* noop */ }
    return
  }

  // For all other messages → run the chatbot brain
  if (body) {
    try {
      const { processMessage } = await import('@/lib/chatbot/brain')

      // Load customer name for context
      const { data: custProfile } = await supabase
        .from('customer_profiles')
        .select('name, phone')
        .eq('id', customerId)
        .maybeSingle()

      const result = await processMessage(body, {
        conversationId,
        customerId,
        customerName: custProfile?.name ?? name,
        customerPhone: phone,
        channel: 'whatsapp',
        channelCreds,
        recipientId: phone,
      })

      console.log(`[chatbot brain] ${result.autoSent ? 'sent' : 'drafted'} reply (${result.model}, ${result.confidence}, ${result.language}, ${result.latencyMs}ms, $${result.costUsd.toFixed(4)})`)
    } catch (e) {
      console.error('[chatbot brain] error:', e)
    }
  }

  // Mark the inbound message as read
  try {
    await markRead(msg.id, undefined, channelCreds)
  } catch {
    /* noop */
  }
}

async function handleStatus(st: MetaStatus) {
  const { getPublicServerClient } = await import('@/lib/chat/supabase-server')
  const supabase = getPublicServerClient()

  // ─── Campaign message tracking ──────────────────────────────────────────
  // Look up this wa_message_id in campaign_messages to update funnel status
  const { data: cm } = await supabase
    .from('campaign_messages')
    .select('id, campaign_id, status')
    .eq('wa_message_id', st.id)
    .maybeSingle()

  if (cm) {
    const now = new Date().toISOString()
    const updates: Record<string, unknown> = {}

    if (st.status === 'delivered' && cm.status !== 'read') {
      updates.status = 'delivered'
      updates.delivered_at = now
    } else if (st.status === 'read') {
      updates.status = 'read'
      updates.read_at = now
      // Also fill delivered_at if it was missed
      if (cm.status === 'sent') updates.delivered_at = now
    } else if (st.status === 'failed') {
      updates.status = 'failed'
      updates.failed_at = now
      updates.error_message = st.errors?.map((e) => e.message).join('; ') ?? null
    }

    if (Object.keys(updates).length > 0) {
      await supabase.from('campaign_messages').update(updates).eq('id', cm.id)

      // Update cached counts on the campaigns table
      await refreshCampaignCounts(cm.campaign_id)
    }
  }

  // ─── Inbox message tracking (mark sent/delivered/read in chat.messages) ──
  try {
    const { getChatServerClient } = await import('@/lib/chat/supabase-server')
    const chat = getChatServerClient()
    const now = new Date().toISOString()
    const updates: Record<string, unknown> = {}
    if (st.status === 'delivered') {
      updates.delivery_status = 'delivered'
      updates.delivered_at = now
    } else if (st.status === 'read') {
      updates.delivery_status = 'read'
      updates.read_at = now
      updates.delivered_at = now // ensure delivered is implied
    } else if (st.status === 'sent') {
      updates.delivery_status = 'sent'
    } else if (st.status === 'failed') {
      updates.delivery_status = 'failed'
      updates.error = st.errors?.map((e) => e.message).join('; ') ?? null
    }
    if (Object.keys(updates).length > 0) {
      // Don't downgrade a 'read' message back to 'delivered' if events arrive out of order
      const { data: existing } = await chat
        .from('messages')
        .select('id, delivery_status')
        .eq('external_message_id', st.id)
        .maybeSingle()
      if (existing && !(existing.delivery_status === 'read' && st.status === 'delivered')) {
        await chat.from('messages').update(updates).eq('id', existing.id)
      }
    }
  } catch (e) {
    console.warn('[wa status] inbox message update failed:', e)
  }

  if (st.status === 'failed') {
    console.warn(`[wa status] message ${st.id} failed:`, st.errors)
  }
}

/** Recalculate cached analytics counts on the campaigns row */
async function refreshCampaignCounts(campaignId: string) {
  const { getPublicServerClient } = await import('@/lib/chat/supabase-server')
  const supabase = getPublicServerClient()

  const { data: rows } = await supabase
    .from('campaign_messages')
    .select('status, clicked')
    .eq('campaign_id', campaignId)

  if (!rows) return

  let sent = 0, failed = 0, delivered = 0, read = 0, clicked = 0
  for (const r of rows) {
    if (r.status === 'failed') { failed++ }
    else { sent++ }
    if (r.status === 'delivered' || r.status === 'read') delivered++
    if (r.status === 'read') read++
    if (r.clicked) clicked++
  }

  await supabase.from('campaigns').update({
    sent_count: sent,
    failed_count: failed,
    delivered_count: delivered,
    read_count: read,
    clicked_count: clicked,
  }).eq('id', campaignId)
}

function normaliseBody(msg: MetaMessage): string | null {
  if (msg.type === 'text') return msg.text?.body ?? null
  if (msg.type === 'interactive') {
    return (
      msg.interactive?.list_reply?.title ??
      msg.interactive?.button_reply?.title ??
      null
    )
  }
  if (msg.type === 'button') return msg.button?.text ?? null
  if (msg.type === 'image') return msg.image?.caption ?? '[image]'
  if (msg.type === 'audio') return '[audio]'
  if (msg.type === 'video') return '[video]'
  if (msg.type === 'document') return `[document: ${msg.document?.filename ?? ''}]`
  if (msg.type === 'sticker') return '[sticker]'
  if (msg.type === 'reaction') return msg.reaction?.emoji ?? '[reaction]'
  if (msg.type === 'location') {
    const { latitude, longitude, name, address } = msg.location ?? ({} as never)
    return `📍 ${name ?? address ?? ''} (${latitude},${longitude})`
  }
  return null
}

function collectMediaIds(msg: MetaMessage): string[] {
  const id =
    msg.image?.id ??
    msg.audio?.id ??
    msg.video?.id ??
    msg.document?.id ??
    msg.sticker?.id ??
    null
  return id ? [id] : []
}

// Return a simple media type tag so the UI knows how to render it
function detectMediaType(msg: MetaMessage): 'image' | 'audio' | 'video' | 'document' | null {
  if (msg.image) return 'image'
  if (msg.sticker) return 'image'
  if (msg.audio) return 'audio'
  if (msg.video) return 'video'
  if (msg.document) return 'document'
  return null
}
