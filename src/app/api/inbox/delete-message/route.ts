import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export async function POST(req: Request) {
  try {
    const { message_id, mode } = await req.json()

    if (!message_id) {
      return NextResponse.json({ success: false, error: 'message_id required' }, { status: 400 })
    }

    const supabase = getChatServerClient()

    if (mode === 'for_all') {
      const { error } = await supabase
        .from('messages')
        .delete()
        .eq('id', message_id)

      if (error) throw error
    } else {
      const { error } = await supabase
        .from('messages')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', message_id)

      if (error) throw error
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[delete-message]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
