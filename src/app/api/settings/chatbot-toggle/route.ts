import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

// GET — read current chatbot status
export async function GET() {
  const supabase = getChatServerClient()
  const { data } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'chatbot_enabled')
    .maybeSingle()

  return NextResponse.json({ enabled: data?.value === 'true' })
}

// POST — toggle chatbot on/off
export async function POST(req: Request) {
  const { enabled } = await req.json()
  const supabase = getChatServerClient()

  const { error } = await supabase
    .from('settings')
    .upsert({ key: 'chatbot_enabled', value: String(!!enabled) }, { onConflict: 'key' })

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, enabled: !!enabled })
}
