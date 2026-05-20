import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

// POST /api/inbox/mark-read — mark a conversation as read (crew opened it)
export async function POST(req: Request) {
  try {
    const { conversation_id } = (await req.json()) as { conversation_id: string }
    if (!conversation_id) {
      return NextResponse.json({ success: false, error: 'conversation_id is required' }, { status: 400 })
    }

    const supabase = getChatServerClient()
    const { error } = await supabase
      .from('conversations')
      .update({ last_read_at: new Date().toISOString() })
      .eq('id', conversation_id)

    if (error) throw error
    return NextResponse.json({ success: true })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[inbox/mark-read]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
