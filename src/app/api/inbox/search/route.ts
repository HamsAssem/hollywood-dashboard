import { NextResponse } from 'next/server'
import { getChatServerClient, getPublicServerClient } from '@/lib/chat/supabase-server'
import { mapConversation } from '@/lib/chat/inbox-mappers'

export const dynamic = 'force-dynamic'

// GET /api/inbox/search?q=<keyword>&channel_id=<optional>&limit=50
// Fast search across: customer name/phone, order name/id, and message content.
// Returns full conversation objects ready to display — no second fetch needed.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const q = (url.searchParams.get('q') ?? '').trim()
    const channelId = url.searchParams.get('channel_id')
    const limit = parseInt(url.searchParams.get('limit') ?? '50', 10)

    if (!q) {
      return NextResponse.json({ success: true, data: [] })
    }

    const supabase = getChatServerClient()
    const pubSupabase = getPublicServerClient()
    const pattern = `%${q}%`

    // ── Phase 1: find matching conversation IDs from all sources in parallel ──
    const [custResult, orderResult, msgResult] = await Promise.all([
      // Customer profiles — fastest, smallest table
      supabase
        .from('customer_profiles')
        .select('id')
        .or(`name.ilike.${pattern},phone.ilike.${pattern},tags.cs.{${q.toLowerCase()}}`)
        .limit(100),

      // WhatsApp orders — search order_name (#45914), customer_name, phone
      pubSupabase
        .from('bb_whatsapp_orders')
        .select('conversation_id')
        .or(`order_name.ilike.${pattern},order_id.ilike.${pattern},customer_name.ilike.${pattern},customer_phone.ilike.${pattern}`)
        .order('created_at', { ascending: false })
        .limit(100),

      // Messages content — heaviest query, limit it
      supabase
        .from('messages')
        .select('conversation_id')
        .ilike('content', pattern)
        .order('created_at', { ascending: false })
        .limit(200),
    ])

    if (custResult.error) { console.error('[search] cust error:', custResult.error); throw custResult.error }
    if (orderResult.error) { console.error('[search] order error:', orderResult.error); throw orderResult.error }
    if (msgResult.error) { console.error('[search] msg error:', msgResult.error); throw msgResult.error }

    console.log(`[search] q="${q}" hits: cust=${custResult.data?.length ?? 0} order=${orderResult.data?.length ?? 0} msg=${msgResult.data?.length ?? 0}`)

    // Get conversation IDs for matching customers
    const custIds = (custResult.data ?? []).map((c) => c.id)
    let custConvIds: string[] = []
    if (custIds.length > 0) {
      const { data: custConvs } = await supabase
        .from('conversations')
        .select('id')
        .in('customer_id', custIds)
        .limit(200)
      custConvIds = (custConvs ?? []).map((c) => c.id)
    }

    // Merge & deduplicate — order: customer hits first, then orders, then messages
    const seen = new Set<string>()
    const convIds: string[] = []
    const addId = (id: string) => {
      if (id && !seen.has(id)) { seen.add(id); convIds.push(id) }
    }

    // Customer matches first (name/phone search — most likely intent)
    for (const id of custConvIds) addId(id)
    // Order matches next
    for (const o of orderResult.data ?? []) addId(o.conversation_id)
    // Message content matches last
    for (const m of msgResult.data ?? []) addId(m.conversation_id)

    // Apply channel filter
    let finalIds = convIds.slice(0, limit)
    if (channelId && channelId !== 'all' && finalIds.length > 0) {
      const { data: filtered } = await supabase
        .from('conversations')
        .select('id')
        .in('id', finalIds)
        .eq('wa_channel_id', channelId)
      const filteredSet = new Set((filtered ?? []).map((c) => c.id))
      finalIds = finalIds.filter((id) => filteredSet.has(id))
    }

    console.log(`[search] finalIds=${finalIds.length}`, finalIds.slice(0, 5))

    if (finalIds.length === 0) {
      return NextResponse.json({ success: true, data: [], conversations: [] })
    }

    // ── Phase 2: fetch full conversation objects for the hits ──
    const { data: convs, error: convErr } = await supabase
      .from('conversations')
      .select('id, customer_id, channel, status, priority, bot_paused, last_message_at, last_customer_at, last_read_at, assigned_staff_id, summary, wa_channel_id')
      .in('id', finalIds)

    if (convErr) throw convErr
    if (!convs || convs.length === 0) {
      return NextResponse.json({ success: true, data: finalIds, conversations: [] })
    }

    const customerIds = [...new Set(convs.map((c) => c.customer_id))]
    const hitConvIds = convs.map((c) => c.id)

    const [custDataResult, ...msgDataResults] = await Promise.all([
      supabase
        .from('customer_profiles')
        .select('id, name, phone, ig_handle, tags, lifetime_orders, lifetime_value_egp')
        .in('id', customerIds),
      // Get last message for each conversation (batch in chunks of 200)
      ...(() => {
        const chunks: string[][] = []
        for (let i = 0; i < hitConvIds.length; i += 200) {
          chunks.push(hitConvIds.slice(i, i + 200))
        }
        return chunks.map((chunk) =>
          supabase
            .from('messages')
            .select('id, conversation_id, role, content, intent, confidence, model, requires_review, review_reason, reviewed_at, was_sent, media_urls, media_analysis, tool_calls, staff_name, created_at')
            .in('conversation_id', chunk)
            .order('created_at', { ascending: false })
            .limit(chunk.length * 3)
        )
      })(),
    ])

    if (custDataResult.error) throw custDataResult.error
    const byCustomer = new Map((custDataResult.data ?? []).map((c) => [c.id, c]))

    const lastByConv = new Map<string, any>()
    const pendingByConv = new Map<string, number>()
    for (const result of msgDataResults) {
      if (result.error) throw result.error
      for (const m of (result.data ?? []) as any[]) {
        if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m)
        if (m.requires_review && !m.reviewed_at) {
          pendingByConv.set(m.conversation_id, (pendingByConv.get(m.conversation_id) ?? 0) + 1)
        }
      }
    }

    // Build mapped conversations in the same order as finalIds
    const convById = new Map(convs.map((c) => [c.id, c]))
    const mapped = finalIds
      .map((id) => {
        const c = convById.get(id)
        if (!c) return null
        const customer = byCustomer.get(c.customer_id)
        if (!customer) return null
        return mapConversation(c, customer, lastByConv.get(c.id) ?? null, pendingByConv.get(c.id) ?? 0)
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)

    return NextResponse.json({ success: true, data: finalIds, conversations: mapped })
  } catch (err) {
    console.error('[inbox/search]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
