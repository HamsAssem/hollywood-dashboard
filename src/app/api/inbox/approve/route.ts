import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'
import { sendText, getChannelCreds, type ChannelCreds } from '@/lib/whatsapp/client'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/inbox/approve
// Body: { message_id, edited_content?, staff_id? }
//
// Flow:
//   1. Load the draft row
//   2. If edited_content differs, stash original in staff_edit_original and
//      compute a rough edit_distance
//   3. Mark reviewed_at + was_sent=true + sent_at=now()
//   4. Fire the n8n send webhook (WhatsApp / Instagram) so the reply actually ships
//   5. Touch the conversation back to 'active'
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { message_id, edited_content, staff_id } = body as {
      message_id: string
      edited_content?: string
      staff_id?: string
    }
    if (!message_id) {
      return NextResponse.json(
        { success: false, error: 'message_id is required' },
        { status: 400 },
      )
    }

    const supabase = getChatServerClient()

    const { data: msg, error: fetchErr } = await supabase
      .from('messages')
      .select('id, conversation_id, content, requires_review, reviewed_at')
      .eq('id', message_id)
      .single()
    if (fetchErr || !msg) throw fetchErr ?? new Error('message not found')
    if (msg.reviewed_at) {
      return NextResponse.json(
        { success: false, error: 'message already reviewed' },
        { status: 409 },
      )
    }

    const finalContent =
      typeof edited_content === 'string' && edited_content.trim().length > 0
        ? edited_content
        : (msg.content ?? '')
    const original = msg.content ?? ''
    const edited = finalContent !== original
    const editDistance = edited ? editRatio(original, finalContent) : 0

    const now = new Date().toISOString()
    const patch: Record<string, unknown> = {
      content: finalContent,
      reviewed_at: now,
      was_sent: true,
      sent_at: now,
    }
    if (edited) {
      patch.staff_edit_original = original
      patch.staff_edit_distance = editDistance
    }

    // Look up the recipient phone from the conversation → customer
    const { data: conv } = await supabase
      .from('conversations')
      .select('customer_id, channel, wa_channel_id')
      .eq('id', msg.conversation_id)
      .single()
    let phone: string | null = null
    if (conv) {
      const { data: cust } = await supabase
        .from('customer_profiles')
        .select('phone')
        .eq('id', conv.customer_id)
        .single()
      phone = cust?.phone ?? null
    }

    // Resolve per-channel credentials
    let creds: ChannelCreds | undefined
    if (conv?.wa_channel_id) {
      creds = await getChannelCreds(conv.wa_channel_id)
    }

    // Ship via WhatsApp Cloud API BEFORE marking sent, so we can record the
    // external_message_id and surface failures to the reviewer.
    let externalId: string | null = null
    let sendError: string | null = null
    if (phone && conv?.channel === 'whatsapp') {
      try {
        const waRes = await sendText(phone, finalContent, undefined, creds)
        externalId = waRes.messages?.[0]?.id ?? null
      } catch (e) {
        sendError = e instanceof Error ? e.message : String(e)
      }
    }

    if (sendError) {
      patch.was_sent = false
      patch.sent_at = null
      patch.error = sendError
    } else if (externalId) {
      patch.external_message_id = externalId
    }

    const { error: updErr } = await supabase
      .from('messages')
      .update(patch)
      .eq('id', message_id)
    if (updErr) throw updErr

    // Move conversation back to active (review cleared)
    if (!sendError) {
      await supabase
        .from('conversations')
        .update({ status: 'active' })
        .eq('id', msg.conversation_id)
    }

    return NextResponse.json({
      success: !sendError,
      edited,
      editDistance,
      external_id: externalId,
      error: sendError,
    })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}

// Rough character-level edit ratio in [0,1]. Good enough for analytics;
// not a full Levenshtein.
function editRatio(a: string, b: string): number {
  if (!a && !b) return 0
  const len = Math.max(a.length, b.length)
  if (len === 0) return 0
  let common = 0
  const min = Math.min(a.length, b.length)
  for (let i = 0; i < min; i++) if (a[i] === b[i]) common++
  return Math.max(0, Math.min(1, 1 - common / len))
}
