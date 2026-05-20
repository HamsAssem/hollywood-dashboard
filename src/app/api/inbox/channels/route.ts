import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

// GET /api/inbox/channels — list all active WhatsApp channels
export async function GET() {
  try {
    const supabase = getChatServerClient()
    const { data, error } = await supabase
      .from('wa_channels')
      .select('id, phone_number_id, display_name, phone_number, is_default, is_active, created_at')
      .eq('is_active', true)
      .order('is_default', { ascending: false })
      .order('display_name', { ascending: true })

    if (error) throw error

    return NextResponse.json({ success: true, data: data ?? [] })
  } catch (err) {
    console.error('[inbox/channels]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}

// POST /api/inbox/channels — create a new channel
// Body: { phone_number_id, display_name, phone_number?, waba_id?, access_token?, is_default? }
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { phone_number_id, display_name, phone_number, waba_id, access_token, is_default } = body as {
      phone_number_id: string
      display_name: string
      phone_number?: string
      waba_id?: string
      access_token?: string
      is_default?: boolean
    }

    if (!phone_number_id || !display_name) {
      return NextResponse.json(
        { success: false, error: 'phone_number_id and display_name are required' },
        { status: 400 },
      )
    }

    const supabase = getChatServerClient()

    if (is_default) {
      await supabase
        .from('wa_channels')
        .update({ is_default: false })
        .eq('is_default', true)
    }

    const { data, error } = await supabase
      .from('wa_channels')
      .insert({
        phone_number_id,
        display_name,
        phone_number: phone_number ?? null,
        waba_id: waba_id ?? null,
        access_token: access_token ?? null,
        is_default: is_default ?? false,
      })
      .select('id, phone_number_id, display_name, phone_number, is_default, is_active')
      .single()

    if (error) throw error

    return NextResponse.json({ success: true, data })
  } catch (err) {
    console.error('[inbox/channels POST]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}

// PATCH /api/inbox/channels — update a channel
// Body: { id, display_name?, phone_number?, waba_id?, access_token?, is_default?, is_active? }
export async function PATCH(req: Request) {
  try {
    const body = await req.json()
    const { id, ...updates } = body as {
      id: string
      display_name?: string
      phone_number?: string
      waba_id?: string
      access_token?: string
      is_default?: boolean
      is_active?: boolean
    }

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'id is required' },
        { status: 400 },
      )
    }

    const supabase = getChatServerClient()

    if (updates.is_default) {
      await supabase
        .from('wa_channels')
        .update({ is_default: false })
        .eq('is_default', true)
    }

    const { data, error } = await supabase
      .from('wa_channels')
      .update(updates)
      .eq('id', id)
      .select('id, phone_number_id, display_name, phone_number, is_default, is_active')
      .single()

    if (error) throw error

    return NextResponse.json({ success: true, data })
  } catch (err) {
    console.error('[inbox/channels PATCH]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
