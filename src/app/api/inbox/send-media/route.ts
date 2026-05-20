import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'
import {
  uploadMedia,
  sendImage,
  sendAudio,
  sendVideo,
  getChannelCreds,
  type ChannelCreds,
} from '@/lib/whatsapp/client'
import { recordMessage } from '@/lib/whatsapp/ingest'
import { STAFF_MEMBERS } from '@/lib/constants'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/inbox/send-media — staff sends an image or voice note
// Body: FormData with fields:
//   conversation_id: string
//   staff_id?: string
//   caption?: string  (only for images)
//   file: File (image or audio)
export async function POST(req: Request) {
  try {
    const form = await req.formData()
    const conversationId = form.get('conversation_id') as string
    const staffId = form.get('staff_id') as string | null
    const caption = form.get('caption') as string | null
    const file = form.get('file') as File | null

    if (!conversationId || !file) {
      return NextResponse.json(
        { success: false, error: 'conversation_id and file are required' },
        { status: 400 },
      )
    }

    // Validate file type
    const mime = file.type
    const isImage = mime.startsWith('image/')
    const isAudio = mime.startsWith('audio/') || mime === 'application/ogg'
    const isVideo = mime.startsWith('video/')
    if (!isImage && !isAudio && !isVideo) {
      return NextResponse.json(
        { success: false, error: 'Only images, videos, and audio files are supported' },
        { status: 400 },
      )
    }

    // Max 16MB (WhatsApp limit)
    if (file.size > 16 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: 'File too large (max 16MB)' },
        { status: 400 },
      )
    }

    const supabase = getChatServerClient()
    const { data: conv, error: convErr } = await supabase
      .from('conversations')
      .select('customer_id, channel, wa_channel_id')
      .eq('id', conversationId)
      .single()
    if (convErr || !conv) throw convErr ?? new Error('conversation not found')

    const { data: customer } = await supabase
      .from('customer_profiles')
      .select('phone')
      .eq('id', conv.customer_id)
      .single()
    if (!customer?.phone) {
      return NextResponse.json(
        { success: false, error: 'customer phone missing' },
        { status: 400 },
      )
    }

    // Resolve channel credentials
    let creds: ChannelCreds | undefined
    if (conv.wa_channel_id) {
      creds = await getChannelCreds(conv.wa_channel_id)
    }

    // Upload the file to WhatsApp
    const buffer = Buffer.from(await file.arrayBuffer())
    // WhatsApp requires audio/ogg — browsers may record as audio/webm
    const uploadMime = (isAudio && mime.includes('webm')) ? 'audio/ogg' : mime
    const uploadName = (isAudio && !file.name.endsWith('.ogg')) ? 'voice-note.ogg' : file.name

    let mediaId: string
    let sendError: string | null = null
    try {
      mediaId = await uploadMedia(buffer, uploadMime, uploadName, creds)
    } catch (e) {
      const uploadErr = e instanceof Error ? e.message : String(e)
      console.error('[send-media] upload failed:', uploadErr)
      return NextResponse.json(
        { success: false, error: `Media upload failed: ${uploadErr}` },
        { status: 502 },
      )
    }

    // Send the message
    let externalId: string | null = null
    try {
      if (isImage) {
        const waRes = await sendImage(customer.phone, mediaId, caption || undefined, creds)
        externalId = waRes.messages?.[0]?.id ?? null
      } else if (isVideo) {
        const waRes = await sendVideo(customer.phone, mediaId, caption || undefined, creds)
        externalId = waRes.messages?.[0]?.id ?? null
      } else {
        const waRes = await sendAudio(customer.phone, mediaId, creds)
        externalId = waRes.messages?.[0]?.id ?? null
      }
    } catch (e) {
      sendError = e instanceof Error ? e.message : String(e)
    }

    const now = new Date().toISOString()
    const staffName = STAFF_MEMBERS.find((s) => s.id === staffId)?.name ?? null
    const displayContent = isImage
      ? (caption ? `📷 ${caption}` : '[image]')
      : isVideo
      ? (caption ? `🎥 ${caption}` : '[video]')
      : '[voice note]'
    const detectedMediaType = isImage ? 'image' as const : isVideo ? 'video' as const : 'audio' as const

    const msg = await recordMessage({
      conversationId,
      customerId: conv.customer_id,
      role: 'staff',
      content: displayContent,
      mediaUrls: [mediaId],
      mediaType: detectedMediaType,
      externalMessageId: externalId,
      wasSent: !sendError,
    })

    // Update staff name on the message
    if (staffName) {
      await supabase
        .from('messages')
        .update({ staff_name: staffName, reviewed_at: now, sent_at: sendError ? null : now })
        .eq('id', msg.id)
    }

    // Update conversation timestamp
    await supabase
      .from('conversations')
      .update({ last_message_at: now })
      .eq('id', conversationId)

    return NextResponse.json({
      success: !sendError,
      message_id: msg.id,
      external_id: externalId,
      error: sendError ?? undefined,
    })
  } catch (err) {
    console.error('[inbox/send-media]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
