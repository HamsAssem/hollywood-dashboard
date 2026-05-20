import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'
import { sendText, getChannelCreds, type ChannelCreds } from '@/lib/whatsapp/client'
import { STAFF_MEMBERS } from '@/lib/constants'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/inbox/send — staff composes and ships a reply directly from the
// dashboard. Goes straight to WhatsApp Cloud API (no n8n hop, no Chatwoot).
// Body: { conversation_id, content, staff_id? }
export async function POST(req: Request) {
  try {
    const { conversation_id, content, staff_id } = (await req.json()) as {
      conversation_id: string
      content: string
      staff_id?: string
    }
    if (!conversation_id || !content?.trim()) {
      return NextResponse.json(
        { success: false, error: 'conversation_id and content are required' },
        { status: 400 },
      )
    }

    const supabase = getChatServerClient()
    const { data: conv, error: convErr } = await supabase
      .from('conversations')
      .select('customer_id, channel, wa_channel_id')
      .eq('id', conversation_id)
      .single()
    if (convErr || !conv) throw convErr ?? new Error('conversation not found')

    const { data: customer } = await supabase
      .from('customer_profiles')
      .select('phone')
      .eq('id', conv.customer_id)
      .single()
    if (!customer?.phone) {
      return NextResponse.json(
        { success: false, error: 'customer phone missing — cannot send' },
        { status: 400 },
      )
    }

    // Resolve channel credentials for sending
    let creds: ChannelCreds | undefined
    if (conv.wa_channel_id) {
      creds = await getChannelCreds(conv.wa_channel_id)
    }

    let externalId: string | null = null
    let sendError: string | null = null
    try {
      const waRes = await sendText(customer.phone, content.trim(), undefined, creds)
      externalId = waRes.messages?.[0]?.id ?? null
    } catch (e) {
      sendError = e instanceof Error ? e.message : String(e)
    }

    const now = new Date().toISOString()
    const staffName = STAFF_MEMBERS.find((s) => s.id === staff_id)?.name ?? null
    const { data: inserted, error: insErr } = await supabase
      .from('messages')
      .insert({
        conversation_id,
        customer_id: conv.customer_id,
        role: 'staff',
        content: content.trim(),
        reviewed_at: now,
        staff_name: staffName,
        was_sent: !sendError,
        sent_at: sendError ? null : now,
        external_message_id: externalId,
        wa_message_id: externalId,
        error: sendError,
      })
      .select('id')
      .single()
    if (insErr) throw insErr

    // Update conversation timestamp so realtime triggers + list reorders
    await supabase
      .from('conversations')
      .update({ last_message_at: now })
      .eq('id', conversation_id)

    return NextResponse.json({
      success: !sendError,
      message_id: inserted.id,
      external_id: externalId,
      wa_error: sendError ?? undefined,
    })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
