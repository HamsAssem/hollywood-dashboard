import { NextResponse } from 'next/server'
import { getChatServerClient } from '@/lib/chat/supabase-server'
import { STAFF_MEMBERS } from '@/lib/constants'

export const dynamic = 'force-dynamic'

// GET /api/inbox/staff-stats — per-staff performance metrics
export async function GET() {
  try {
    const supabase = getChatServerClient()
    const todayStart = new Date()
    todayStart.setUTCHours(0, 0, 0, 0)
    const iso = todayStart.toISOString()

    // Pull all staff/agent messages that have a staff_name (reviewed or sent by staff)
    const { data: msgs, error } = await supabase
      .from('messages')
      .select('id, role, staff_name, reviewed_at, was_sent, created_at')
      .not('staff_name', 'is', null)
      .gte('created_at', iso)
    if (error) throw error

    const staffMap = new Map<string, { sent: number; reviewed: number; name: string }>()

    // Initialize all known staff
    for (const s of STAFF_MEMBERS) {
      staffMap.set(s.name, { sent: 0, reviewed: 0, name: s.name })
    }

    for (const m of msgs ?? []) {
      if (!m.staff_name) continue
      if (!staffMap.has(m.staff_name)) {
        staffMap.set(m.staff_name, { sent: 0, reviewed: 0, name: m.staff_name })
      }
      const entry = staffMap.get(m.staff_name)!
      if (m.role === 'staff') entry.sent++
      if (m.reviewed_at) entry.reviewed++
    }

    const stats = Array.from(staffMap.values()).sort(
      (a, b) => b.sent + b.reviewed - (a.sent + a.reviewed),
    )

    return NextResponse.json({ success: true, data: stats })
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
