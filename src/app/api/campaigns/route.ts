import { NextResponse } from 'next/server'
import { getPublicServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

// GET /api/campaigns — list all campaigns
export async function GET() {
  try {
    const supabase = getPublicServerClient()
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) throw error
    return NextResponse.json({ success: true, data: data ?? [] })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns GET]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

// POST /api/campaigns — create a new campaign
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, message_type, template_name, template_language, template_components, custom_message, recipients, scheduled_at, discount_code } = body as {
      name: string
      message_type: 'template' | 'custom'
      template_name?: string
      template_language?: string
      template_components?: unknown[]
      custom_message?: string
      recipients: Array<{ name: string; phone: string }>
      scheduled_at?: string | null
      discount_code?: string | null
    }

    if (!name) {
      return NextResponse.json({ success: false, error: 'Campaign name is required' }, { status: 400 })
    }
    if (!recipients || recipients.length === 0) {
      return NextResponse.json({ success: false, error: 'At least one recipient is required' }, { status: 400 })
    }
    if (message_type === 'template' && !template_name) {
      return NextResponse.json({ success: false, error: 'Template name is required for template campaigns' }, { status: 400 })
    }
    if (message_type === 'custom' && !custom_message) {
      return NextResponse.json({ success: false, error: 'Message content is required for custom campaigns' }, { status: 400 })
    }

    const supabase = getPublicServerClient()
    const status = scheduled_at ? 'scheduled' : 'draft'

    const row: Record<string, unknown> = {
      name,
      status,
      message_type,
      template_name: template_name ?? null,
      template_language: template_language ?? 'en',
      template_components: template_components ?? null,
      custom_message: custom_message ?? null,
      recipients,
      total_recipients: recipients.length,
      sent_count: 0,
      failed_count: 0,
      scheduled_at: scheduled_at ?? null,
      discount_code: discount_code ?? null,
    }

    let result = await supabase.from('campaigns').insert(row).select().single()
    // If discount_code column doesn't exist yet, retry without it
    if (result.error && result.error.message?.includes('discount_code')) {
      delete row.discount_code
      result = await supabase.from('campaigns').insert(row).select().single()
    }
    if (result.error) throw result.error
    return NextResponse.json({ success: true, data: result.data })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns POST]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

// DELETE /api/campaigns — delete a campaign
export async function DELETE(req: Request) {
  try {
    const body = await req.json()
    const { id } = body as { id: string }
    if (!id) {
      return NextResponse.json({ success: false, error: 'id is required' }, { status: 400 })
    }
    const supabase = getPublicServerClient()
    const { error } = await supabase.from('campaigns').delete().eq('id', id)
    if (error) throw error
    return NextResponse.json({ success: true })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns DELETE]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

// PATCH /api/campaigns — update campaign status
export async function PATCH(req: Request) {
  try {
    const body = await req.json()
    const { id, status } = body as { id: string; status: string }
    if (!id || !status) {
      return NextResponse.json({ success: false, error: 'id and status are required' }, { status: 400 })
    }
    const supabase = getPublicServerClient()
    const { data, error } = await supabase
      .from('campaigns')
      .update({ status })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return NextResponse.json({ success: true, data })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[campaigns PATCH]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
