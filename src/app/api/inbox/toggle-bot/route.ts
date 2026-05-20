import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

// PATCH /api/inbox/toggle-bot — pause or resume automation for a conversation
// Body: { conversation_id, paused: boolean }
export async function PATCH(req: Request) {
  try {
    const { conversation_id, paused } = (await req.json()) as {
      conversation_id: string
      paused: boolean
    }
    if (!conversation_id || typeof paused !== 'boolean') {
      return NextResponse.json(
        { success: false, error: 'conversation_id and paused (boolean) are required' },
        { status: 400 },
      )
    }

    const supabase = getChatServerClient()
    const { error } = await supabase
      .from('conversations')
      .update({ bot_paused: paused })
      .eq('id', conversation_id)
    if (error) throw error

    return NextResponse.json({ success: true, bot_paused: paused })
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
