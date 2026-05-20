import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

const CAMPAIGN_CHANNEL_ID = '2cc23681-bd8f-4524-8eb3-761c712fd071'

/**
 * POST /api/campaigns/enable-analytics
 *
 * One-time call to enable Template Analytics on the WABA via Graph API.
 */
export async function POST() {
  try {
    const supabase = getChatServerClient()
    const { data: channel } = await supabase
      .from('wa_channels')
      .select('waba_id, access_token')
      .eq('id', CAMPAIGN_CHANNEL_ID)
      .single()

    const wabaId = channel?.waba_id || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID
    const token = channel?.access_token || process.env.WHATSAPP_ACCESS_TOKEN
    if (!wabaId || !token) {
      return NextResponse.json({ success: false, error: 'Missing WABA ID or token' }, { status: 400 })
    }

    const apiVersion = process.env.WHATSAPP_API_VERSION || 'v21.0'

    // Try to enable template analytics via the Graph API
    const res = await fetch(
      `https://graph.facebook.com/${apiVersion}/${wabaId}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          is_enabled_for_insights: true,
        }),
      },
    )

    const text = await res.text()
    console.log('[enable-analytics] response:', res.status, text)

    return NextResponse.json({
      success: res.ok,
      status: res.status,
      response: JSON.parse(text),
    })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
