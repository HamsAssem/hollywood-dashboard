import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function env(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is not set`)
  return v
}

// POST /api/whatsapp/create-template
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, language, category, components } = body as {
      name: string
      language: string
      category: string
      components: unknown[]
    }

    const wabaId = env('WHATSAPP_BUSINESS_ACCOUNT_ID')
    const token = env('WHATSAPP_ACCESS_TOKEN')
    const version = process.env.WHATSAPP_API_VERSION || 'v21.0'

    const res = await fetch(
      `https://graph.facebook.com/${version}/${wabaId}/message_templates`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, language, category, components }),
      },
    )

    const data = await res.json()
    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: data.error?.message || JSON.stringify(data) },
        { status: res.status },
      )
    }

    return NextResponse.json({ success: true, data })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[create-template]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
