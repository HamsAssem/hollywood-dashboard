import { NextResponse } from 'next/server'
import { uploadMedia, getChannelCreds } from '@/lib/whatsapp/client'

export const dynamic = 'force-dynamic'

const CAMPAIGN_CHANNEL_ID = '2cc23681-bd8f-4524-8eb3-761c712fd071'

// POST /api/campaigns/upload-image — upload an image for campaign header, returns media ID
export async function POST(req: Request) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) {
      return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 })
    }

    const creds = await getChannelCreds(CAMPAIGN_CHANNEL_ID)
    const buffer = Buffer.from(await file.arrayBuffer())
    const mediaId = await uploadMedia(buffer, file.type, file.name, creds)

    return NextResponse.json({ success: true, media_id: mediaId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns/upload-image]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
