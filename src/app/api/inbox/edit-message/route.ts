import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export async function POST(req: Request) {
  try {
    const { message_id, new_content } = await req.json()

    if (!message_id || !new_content?.trim()) {
      return NextResponse.json({ success: false, error: 'message_id and new_content required' }, { status: 400 })
    }

    const supabase = getChatServerClient()

    const { data: msg, error: msgErr } = await supabase
      .from('messages')
      .select('id, content')
      .eq('id', message_id)
      .single()

    if (msgErr || !msg) {
      return NextResponse.json({ success: false, error: 'Message not found' }, { status: 404 })
    }

    const { error: updateErr } = await supabase
      .from('messages')
      .update({
        edited_content: msg.content,
        content: new_content.trim(),
        edited_at: new Date().toISOString(),
      })
      .eq('id', message_id)

    if (updateErr) throw updateErr

    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[edit-message]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
