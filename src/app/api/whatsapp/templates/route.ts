import { NextRequest, NextResponse } from 'next/server'
import { listTemplates, listTemplatesForChannel } from '@/lib/whatsapp/client'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/whatsapp/templates?channel_id=xxx
export async function GET(req: NextRequest) {
  try {
    const channelId = req.nextUrl.searchParams.get('channel_id')
    const all = channelId
      ? await listTemplatesForChannel(channelId)
      : await listTemplates()
    const approved = all.filter((t) => t.status === 'APPROVED')
    return NextResponse.json({ success: true, data: approved })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
