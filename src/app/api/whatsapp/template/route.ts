import { NextResponse } from 'next/server'
import { sendTemplate, getChannelCreds, type TemplateComponent, type ChannelCreds } from '@/lib/whatsapp/client'
import {
  upsertCustomerByPhone,
  upsertConversation,
  recordMessage,
} from '@/lib/whatsapp/ingest'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/whatsapp/template
// Body: {
//   to: "+201xxxxxxxxx" | "201xxxxxxxxx",
//   name?: string | null,
//   template: "order_confirmation",
//   language: "en" | "ar",
//   components: [ { type: "body", parameters: [{ type: "text", text: "..." }] } ],
//   summary?: string   // readable summary for the inbox thread
// }
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      to: string
      name?: string | null
      template: string
      language: string
      components?: TemplateComponent[]
      summary?: string
      channel_id?: string
    }
    if (!body.to || !body.template || !body.language) {
      return NextResponse.json(
        { success: false, error: 'to, template, language are required' },
        { status: 400 },
      )
    }

    // Resolve per-channel credentials if channel_id provided
    let creds: ChannelCreds | undefined
    if (body.channel_id) {
      creds = await getChannelCreds(body.channel_id)
    }

    const { id: customerId } = await upsertCustomerByPhone({
      phone: body.to,
      name: body.name ?? null,
    })
    const { id: conversationId } = await upsertConversation(customerId, 'whatsapp', undefined, body.channel_id)

    const waRes = await sendTemplate(
      body.to,
      body.template,
      body.language,
      body.components ?? [],
      undefined,
      creds,
    )
    const externalId = waRes.messages?.[0]?.id ?? null

    // Use the preview text from the modal; build a readable fallback if missing
    const summary = body.summary || `Template: ${body.template}`
    const { id: messageId } = await recordMessage({
      conversationId,
      customerId,
      role: 'staff',
      content: summary,
      externalMessageId: externalId,
      wasSent: true,
      reviewedAt: new Date().toISOString(),
    })

    return NextResponse.json({
      success: true,
      conversation_id: conversationId,
      customer_id: customerId,
      message_id: messageId,
      external_id: externalId,
    })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
