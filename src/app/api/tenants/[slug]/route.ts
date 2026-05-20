import { NextResponse } from 'next/server'
import { fetchTenantBySlug, updateTenant, isServerSupabaseConfigured, RESERVED_SLUGS } from '@/lib/tenants'
import { SupabaseNotConfiguredError } from '@/lib/tenants/db'
import type { TenantConfig } from '@/lib/tenant-config'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface RouteCtx { params: Promise<{ slug: string }> }

export async function GET(_req: Request, ctx: RouteCtx) {
  const { slug } = await ctx.params
  if (!slug) return NextResponse.json({ success: false, error: 'slug required' }, { status: 400 })
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Supabase not configured', mode: 'preview' }, { status: 503 })
  }
  const tenant = await fetchTenantBySlug(slug)
  if (!tenant) return NextResponse.json({ success: false, error: 'not found' }, { status: 404 })
  return NextResponse.json({ success: true, tenant })
}

export async function PATCH(req: Request, ctx: RouteCtx) {
  try {
    const { slug } = await ctx.params
    if (!slug) return NextResponse.json({ success: false, error: 'slug required' }, { status: 400 })
    // Reserved built-in tenants can't be edited via API — they live in source.
    if (RESERVED_SLUGS.includes(slug)) {
      return NextResponse.json(
        { success: false, mode: 'preview', error: `"${slug}" is a built-in tenant — edit src/lib/tenants/${slug}.ts in source code` },
        { status: 403 },
      )
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { success: false, mode: 'preview', error: 'Supabase not configured — Settings edits will save to your browser only.' },
        { status: 503 },
      )
    }
    const patch = (await req.json()) as Partial<TenantConfig>
    // Don't let callers change the slug — that breaks all the URLs
    if (patch.slug && patch.slug !== slug) {
      return NextResponse.json({ success: false, error: 'cannot change slug — create a new tenant instead' }, { status: 400 })
    }
    const saved = await updateTenant(slug, patch)
    return NextResponse.json({ success: true, tenant: saved })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ success: false, error: err.message, mode: 'preview' }, { status: 503 })
    }
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
