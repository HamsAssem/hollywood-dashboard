import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { upsertCustomerByPhone, upsertConversation, recordMessage } from '@/lib/whatsapp/ingest'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const VERIFY_TOKEN = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? '' // same verify token for all Meta webhooks
const APP_SECRET = process.env.META_APP_SECRET ?? process.env.WHATSAPP_APP_SECRET ?? ''

// ─── Webhook verification (GET) ──────────────────────────────────────────────
export async function GET(req: Request) {
  const url = new URL(req.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token')
  const challenge = url.searchParams.get('hub.challenge')

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    return new NextResponse(challenge ?? '', { status: 200 })
  }
  return new NextResponse('forbidden', { status: 403 })
}

// ─── Inbound Instagram DMs (POST) ────────────────────────────────────────────
export async function POST(req: Request) {
  const raw = await req.text()

  // Verify signature
  if (APP_SECRET) {
    const sig = req.headers.get('x-hub-signature-256')
    const expected = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(raw).digest('hex')
    if (sig !== expected) {
      return new NextResponse('bad signature', { status: 401 })
    }
  }

  let payload: InstagramWebhookPayload
  try {
    payload = JSON.parse(raw)
  } catch {
    return new NextResponse('bad json', { status: 400 })
  }

  await processInstagramPayload(payload).catch((e) => console.error('[ig webhook]', e))
  return NextResponse.json({ received: true })
}

interface InstagramWebhookPayload {
  object: 'instagram'
  entry: Array<{
    id: string
    time: number
    messaging: Array<{
      sender: { id: string }
      recipient: { id: string }
      timestamp: number
      message?: {
        mid: string
        text?: string
        attachments?: Array<{ type: string; payload: { url: string } }>
      }
    }>
  }>
}

async function processInstagramPayload(payload: InstagramWebhookPayload) {
  if (payload.object !== 'instagram') return

  for (const entry of payload.entry ?? []) {
    for (const event of entry.messaging ?? []) {
      if (!event.message) continue // skip read receipts, deliveries, etc.

      const senderIgsid = event.sender.id
      const text = event.message.text ?? ''
      const mediaUrls = (event.message.attachments ?? []).map((a) => a.payload.url)

      // Upsert customer using IGSID as phone placeholder
      // (we don't have their real phone from IG DMs)
      const { id: customerId } = await upsertCustomerByPhone({
        phone: `ig_${senderIgsid}`,
        igHandle: senderIgsid,
      })
      const { id: conversationId } = await upsertConversation(customerId, 'instagram')

      await recordMessage({
        conversationId,
        customerId,
        role: 'customer',
        content: text || (mediaUrls.length > 0 ? '[media]' : ''),
        mediaUrls: mediaUrls.length > 0 ? mediaUrls : undefined,
        externalMessageId: event.message.mid,
      })

      // Check global chatbot switch + per-conversation pause
      const supabase = (await import('@/lib/chat/supabase-server')).getChatServerClient()
      const { data: chatbotSetting } = await supabase.from('settings').select('value').eq('key', 'chatbot_enabled').maybeSingle()
      if (chatbotSetting?.value !== 'true') continue

      const { data: convRow } = await supabase
        .from('conversations')
        .select('bot_paused')
        .eq('id', conversationId)
        .single()
      if (convRow?.bot_paused) continue

      // Run chatbot brain
      if (text) {
        try {
          const { processMessage } = await import('@/lib/chatbot/brain')
          const result = await processMessage(text, {
            conversationId,
            customerId,
            channel: 'instagram',
            recipientId: senderIgsid,
          })
          console.log(`[ig chatbot] ${result.autoSent ? 'sent' : 'drafted'} (${result.model}, ${result.confidence}, ${result.latencyMs}ms)`)
        } catch (e) {
          console.error('[ig chatbot]', e)
        }
      }
    }
  }
}
