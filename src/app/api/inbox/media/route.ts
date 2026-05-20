import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const GRAPH = 'https://graph.facebook.com'

// GET /api/inbox/media?id=<whatsapp_media_id>&conversation_id=<uuid>
// Proxies WhatsApp media through our server so the dashboard can display it.
// Meta media URLs are short-lived and require an access token, so the browser
// cannot fetch them directly.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const mediaId = url.searchParams.get('id')
    const conversationId = url.searchParams.get('conversation_id')

    if (!mediaId) {
      return NextResponse.json(
        { success: false, error: 'id is required' },
        { status: 400 },
      )
    }

    // Resolve the access token — either from the conversation's channel or env default
    let accessToken = process.env.WHATSAPP_ACCESS_TOKEN ?? ''
    if (conversationId) {
      const supabase = getChatServerClient()
      const { data: conv } = await supabase
        .from('conversations')
        .select('wa_channel_id')
        .eq('id', conversationId)
        .maybeSingle()
      if (conv?.wa_channel_id) {
        const { data: ch } = await supabase
          .from('wa_channels')
          .select('access_token')
          .eq('id', conv.wa_channel_id)
          .maybeSingle()
        if (ch?.access_token) accessToken = ch.access_token
      }
    }

    const apiVersion = process.env.WHATSAPP_API_VERSION || 'v21.0'

    // Step 1: Get the download URL from Meta
    const metaRes = await fetch(`${GRAPH}/${apiVersion}/${mediaId}`, {
      headers: { authorization: `Bearer ${accessToken}` },
    })
    if (!metaRes.ok) {
      const text = await metaRes.text().catch(() => '')
      return NextResponse.json(
        { success: false, error: `Meta media lookup ${metaRes.status}: ${text}` },
        { status: 502 },
      )
    }
    const metaJson = (await metaRes.json()) as {
      url: string
      mime_type: string
      sha256: string
      file_size: number
    }

    // Step 2: Download the actual binary from Meta's CDN
    const mediaRes = await fetch(metaJson.url, {
      headers: { authorization: `Bearer ${accessToken}` },
    })
    if (!mediaRes.ok) {
      return NextResponse.json(
        { success: false, error: `Media download ${mediaRes.status}` },
        { status: 502 },
      )
    }

    const buffer = await mediaRes.arrayBuffer()
    const contentType = metaJson.mime_type || mediaRes.headers.get('content-type') || 'application/octet-stream'

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'content-type': contentType,
        'cache-control': 'public, max-age=86400, immutable',
        'content-length': String(buffer.byteLength),
      },
    })
  } catch (err) {
    console.error('[inbox/media]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
