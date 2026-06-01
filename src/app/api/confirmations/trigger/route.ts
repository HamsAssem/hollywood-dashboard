import { NextResponse } from 'next/server'
import { sendTemplate, normalisePhone } from '@/lib/whatsapp/client'
import { upsertCustomerByPhone, upsertConversation, recordMessage } from '@/lib/whatsapp/ingest'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/confirmations/trigger
 *
 * The Hollywood equivalent of the old Shopify order-created webhook. Your
 * external confirmation API calls this for each customer who should receive
 * a confirmation WhatsApp template. We:
 *   1. send the approved Meta template
 *   2. upsert the customer + conversation in Supabase
 *   3. log the outbound message so the thread appears in the Inbox
 *
 * Auth: if CONFIRMATION_API_TOKEN is set, the caller must send
 *   Authorization: Bearer <token>. If unset, the endpoint is open (dev only).
 *
 * Body:
 * {
 *   "phone": "+201024477709",          // required — customer's WhatsApp number
 *   "customer_name": "Sara Hassan",     // optional — used in the template + profile
 *   "template_name": "appointment_confirmation",  // required — approved Meta template name
 *   "language": "ar",                   // optional — defaults to "en"
 *   "variables": ["Sara", "15 June", "2:30 PM", "Maadi branch"]  // optional — body {{1}}, {{2}}, ...
 * }
 */
export async function POST(req: Request) {
  try {
    // Optional bearer-token auth
    const expected = process.env.CONFIRMATION_API_TOKEN
    if (expected) {
      const auth = req.headers.get('authorization') ?? ''
      const token = auth.replace(/^Bearer\s+/i, '')
      if (token !== expected) {
        return NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 })
      }
    }

    const body = (await req.json()) as {
      phone?: string
      customer_name?: string
      template_name?: string
      language?: string
      variables?: string[]
    }

    const phone = normalisePhone(body.phone)
    if (!phone) {
      return NextResponse.json({ success: false, error: 'phone is required' }, { status: 400 })
    }
    if (!body.template_name) {
      return NextResponse.json({ success: false, error: 'template_name is required' }, { status: 400 })
    }

    const language = body.language || 'en'
    const variables = body.variables ?? []

    // Build the template body component from the provided variables
    const components =
      variables.length > 0
        ? [{ type: 'body', parameters: variables.map((v) => ({ type: 'text', text: String(v) })) }]
        : []

    // 1. Send the template via Meta
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sendResult = await sendTemplate(phone, body.template_name, language, components as any)
    const waMessageId = sendResult?.messages?.[0]?.id ?? null

    // 2. Upsert customer + conversation
    const { id: customerId } = await upsertCustomerByPhone({ phone, name: body.customer_name })
    const { id: conversationId } = await upsertConversation(customerId, 'whatsapp')

    // 3. Log the outbound template message so the inbox thread lights up
    await recordMessage({
      conversationId,
      customerId,
      role: 'agent',
      content: `📤 Sent template "${body.template_name}"${variables.length ? ` (${variables.join(', ')})` : ''}`,
      externalMessageId: waMessageId,
      wasSent: true,
    })

    return NextResponse.json({
      success: true,
      conversationId,
      customerId,
      waMessageId,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[confirmations/trigger]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
