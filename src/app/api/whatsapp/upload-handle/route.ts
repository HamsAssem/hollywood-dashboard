import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback
  if (!v) throw new Error(`${name} is not set`)
  return v
}

// POST /api/whatsapp/upload-handle — upload an image and get a handle for template creation
export async function POST(req: Request) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const channelId = formData.get('channel_id') as string | null

    if (!file) {
      return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 })
    }

    // Get access token
    let accessToken: string
    if (channelId) {
      const supabase = getChatServerClient()
      const { data: channel } = await supabase
        .from('wa_channels')
        .select('access_token')
        .eq('id', channelId)
        .single()
      accessToken = channel?.access_token || env('WHATSAPP_ACCESS_TOKEN')
    } else {
      accessToken = env('WHATSAPP_ACCESS_TOKEN')
    }

    const appId = env('META_APP_ID', '730579912372955')
    const version = process.env.WHATSAPP_API_VERSION || 'v21.0'
    const fileBytes = await file.arrayBuffer()
    const fileLength = fileBytes.byteLength

    // Step 1: Create upload session
    const sessionRes = await fetch(
      `https://graph.facebook.com/${version}/${appId}/uploads?file_length=${fileLength}&file_type=${file.type}&access_token=${accessToken}`,
      { method: 'POST' },
    )
    const sessionData = await sessionRes.json() as { id?: string; error?: { message: string } }
    if (!sessionRes.ok || !sessionData.id) {
      return NextResponse.json(
        { success: false, error: `Upload session failed: ${sessionData.error?.message || JSON.stringify(sessionData)}` },
        { status: 500 },
      )
    }

    // Step 2: Upload file data
    const uploadRes = await fetch(
      `https://graph.facebook.com/${version}/${sessionData.id}`,
      {
        method: 'POST',
        headers: {
          Authorization: `OAuth ${accessToken}`,
          'Content-Type': file.type,
          file_offset: '0',
        },
        body: new Uint8Array(fileBytes),
      },
    )
    const uploadData = await uploadRes.json() as { h?: string; error?: { message: string } }
    if (!uploadRes.ok || !uploadData.h) {
      return NextResponse.json(
        { success: false, error: `File upload failed: ${uploadData.error?.message || JSON.stringify(uploadData)}` },
        { status: 500 },
      )
    }

    return NextResponse.json({ success: true, handle: uploadData.h })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[upload-handle POST]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
