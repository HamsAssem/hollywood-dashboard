import { NextResponse } from 'next/server'
import { tenantSlugExists, RESERVED_SLUGS, isServerSupabaseConfigured } from '@/lib/tenants'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const slug = (url.searchParams.get('slug') ?? '').trim().toLowerCase()
  if (!slug) return NextResponse.json({ success: false, error: 'slug required' }, { status: 400 })

  if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(slug)) {
    return NextResponse.json({ success: true, available: false, reason: 'invalid' })
  }
  if (RESERVED_SLUGS.includes(slug)) {
    return NextResponse.json({ success: true, available: false, reason: 'reserved' })
  }
  if (!isServerSupabaseConfigured()) {
    // No DB to check — assume free; real check happens on submit.
    return NextResponse.json({ success: true, available: true, mode: 'preview' })
  }
  const exists = await tenantSlugExists(slug)
  return NextResponse.json({ success: true, available: !exists, reason: exists ? 'taken' : undefined })
}
