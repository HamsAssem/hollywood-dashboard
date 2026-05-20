import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

function env(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is not set`)
  return v
}

// POST /api/whatsapp/profile-photo — upload a profile photo for a WhatsApp channel
export async function POST(req: Request) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const channelId = formData.get('channel_id') as string | null

    if (!file) {
      return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 })
    }

    // Get channel credentials
    let phoneNumberId: string
    let accessToken: string

    if (channelId) {
      const supabase = getChatServerClient()
      const { data: channel } = await supabase
        .from('wa_channels')
        .select('phone_number_id, access_token')
        .eq('id', channelId)
        .single()
      if (!channel?.phone_number_id) {
        return NextResponse.json({ success: false, error: 'Channel not found' }, { status: 404 })
      }
      phoneNumberId = channel.phone_number_id
      accessToken = channel.access_token || env('WHATSAPP_ACCESS_TOKEN')
    } else {
      phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID')
      accessToken = env('WHATSAPP_ACCESS_TOKEN')
    }

    const version = process.env.WHATSAPP_API_VERSION || 'v21.0'
    const appId = process.env.META_APP_ID || ''

    // Step 1: Create upload session
    const fileBytes = await file.arrayBuffer()
    const fileLength = fileBytes.byteLength

    const sessionRes = await fetch(
      `https://graph.facebook.com/${version}/${appId}/uploads?file_length=${fileLength}&file_type=${file.type}&access_token=${accessToken}`,
      { method: 'POST' },
    )
    const sessionData = await sessionRes.json() as { id?: string; error?: { message: string } }
    if (!sessionRes.ok || !sessionData.id) {
      // Fallback: try direct profile picture URL update
      return await updateWithUrl(phoneNumberId, accessToken, version, file, fileBytes)
    }

    const uploadSessionId = sessionData.id

    // Step 2: Upload file data
    const uploadRes = await fetch(
      `https://graph.facebook.com/${version}/${uploadSessionId}`,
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
        { success: false, error: `Upload failed: ${uploadData.error?.message || JSON.stringify(uploadData)}` },
        { status: 500 },
      )
    }

    const handle = uploadData.h

    // Step 3: Set as profile picture
    const profileRes = await fetch(
      `https://graph.facebook.com/${version}/${phoneNumberId}/whatsapp_business_profile`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          profile_picture_handle: handle,
        }),
      },
    )
    const profileData = await profileRes.json()
    if (!profileRes.ok) {
      return NextResponse.json(
        { success: false, error: profileData.error?.message || JSON.stringify(profileData) },
        { status: profileRes.status },
      )
    }

    return NextResponse.json({ success: true, data: profileData })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[profile-photo POST]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

// Fallback: update profile with about/address only (if upload API isn't available)
async function updateWithUrl(
  phoneNumberId: string,
  accessToken: string,
  version: string,
  file: File,
  fileBytes: ArrayBuffer,
): Promise<NextResponse> {
  // Try uploading as media first, then use as profile pic
  const form = new FormData()
  form.append('messaging_product', 'whatsapp')
  form.append('type', file.type)
  form.append('file', new Blob([new Uint8Array(fileBytes)], { type: file.type }), file.name)

  const mediaRes = await fetch(
    `https://graph.facebook.com/${version}/${phoneNumberId}/media`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    },
  )
  const mediaData = await mediaRes.json() as { id?: string; error?: { message: string } }

  if (!mediaRes.ok || !mediaData.id) {
    return NextResponse.json(
      { success: false, error: `Media upload failed: ${mediaData.error?.message || JSON.stringify(mediaData)}` },
      { status: 500 },
    )
  }

  return NextResponse.json({
    success: false,
    error: 'Profile photo upload requires META_APP_ID environment variable. Please add it to your Vercel environment variables.',
  }, { status: 400 })
}

// GET /api/whatsapp/profile-photo?channel_id=xxx — get current profile info
export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const channelId = url.searchParams.get('channel_id')

    let phoneNumberId: string
    let accessToken: string

    if (channelId) {
      const supabase = getChatServerClient()
      const { data: channel } = await supabase
        .from('wa_channels')
        .select('phone_number_id, access_token')
        .eq('id', channelId)
        .single()
      if (!channel?.phone_number_id) {
        return NextResponse.json({ success: false, error: 'Channel not found' }, { status: 404 })
      }
      phoneNumberId = channel.phone_number_id
      accessToken = channel.access_token || env('WHATSAPP_ACCESS_TOKEN')
    } else {
      phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID')
      accessToken = env('WHATSAPP_ACCESS_TOKEN')
    }

    const version = process.env.WHATSAPP_API_VERSION || 'v21.0'

    const res = await fetch(
      `https://graph.facebook.com/${version}/${phoneNumberId}/whatsapp_business_profile?fields=profile_picture_url,about,address,description,vertical,websites`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    )
    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json({ success: false, error: data.error?.message || JSON.stringify(data) }, { status: res.status })
    }

    return NextResponse.json({ success: true, data: data.data?.[0] || data })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[profile-photo GET]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
