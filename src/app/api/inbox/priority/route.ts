import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

// PATCH /api/inbox/priority — update conversation priority
// Body: { conversation_id, priority }
export async function PATCH(req: Request) {
  try {
    const { conversation_id, priority } = (await req.json()) as {
      conversation_id: string
      priority: string
    }
    const valid = ['urgent', 'active', 'new', 'idle', 'vip']
    if (!conversation_id || !valid.includes(priority)) {
      return NextResponse.json(
        { success: false, error: `conversation_id required, priority must be one of: ${valid.join(', ')}` },
        { status: 400 },
      )
    }

    const supabase = getChatServerClient()
    const { error } = await supabase
      .from('conversations')
      .update({ priority })
      .eq('id', conversation_id)
    if (error) throw error

    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
