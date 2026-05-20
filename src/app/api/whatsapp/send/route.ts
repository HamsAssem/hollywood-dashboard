import { NextResponse } from 'next/server'
import { sendText, getChannelCreds, type ChannelCreds } from '@/lib/whatsapp/client'
import { getChatServerClient } from '@/lib/chat/supabase-server'
import { recordMessage } from '@/lib/whatsapp/ingest'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/whatsapp/send
// Body: { conversation_id, content, staff_id? }
// Sends a free-form text reply (only works inside the 24h service window).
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
      .select('id, customer_id, channel, wa_channel_id')
      .eq('id', conversation_id)
      .single()
    if (convErr || !conv) throw convErr ?? new Error('conversation not found')

    const { data: customer, error: custErr } = await supabase
      .from('customer_profiles')
      .select('phone')
      .eq('id', conv.customer_id)
      .single()
    if (custErr || !customer?.phone) {
      throw custErr ?? new Error('customer phone not found')
    }

    let creds: ChannelCreds | undefined
    if (conv.wa_channel_id) {
      creds = await getChannelCreds(conv.wa_channel_id)
    }

    const waRes = await sendText(customer.phone, content.trim(), undefined, creds)
    const externalId = waRes.messages?.[0]?.id ?? null

    const inserted = await recordMessage({
      conversationId: conv.id,
      customerId: conv.customer_id,
      role: 'staff',
      content: content.trim(),
      externalMessageId: externalId,
      wasSent: true,
      reviewedAt: new Date().toISOString(),
    })
    if (staff_id) {
      await supabase
        .from('messages')
        .update({ reviewed_by_staff: staff_id })
        .eq('id', inserted.id)
    }

    return NextResponse.json({ success: true, message_id: inserted.id, external_id: externalId })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
