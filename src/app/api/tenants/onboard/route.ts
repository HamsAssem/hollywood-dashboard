import { NextResponse } from 'next/server'
import type { TenantConfig } from '@/lib/tenant-config'
import { insertTenant, isServerSupabaseConfigured, RESERVED_SLUGS } from '@/lib/tenants'
import { SupabaseNotConfiguredError } from '@/lib/tenants/db'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface OnboardBody {
  tenant: TenantConfig
  owner_email?: string
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as OnboardBody | TenantConfig

    // Accept both { tenant, owner_email } and a bare TenantConfig
    let cfg: TenantConfig
    let owner_email: string | undefined
    if ('tenant' in body && body.tenant) {
      cfg = body.tenant
      owner_email = body.owner_email
    } else {
      cfg = body as TenantConfig
    }

    // Required fields
    const required: (keyof TenantConfig)[] = ['slug', 'name', 'brand', 'locale', 'tabs', 'connectors']
    for (const f of required) {
      if (!cfg[f]) return NextResponse.json({ success: false, error: `missing field: ${String(f)}` }, { status: 400 })
    }

    // Slug shape
    if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(cfg.slug)) {
      return NextResponse.json({ success: false, error: 'slug must be 2–48 chars of lowercase letters, digits, and dashes' }, { status: 400 })
    }
    if (RESERVED_SLUGS.includes(cfg.slug)) {
      return NextResponse.json({ success: false, error: `slug "${cfg.slug}" is reserved — pick another` }, { status: 409 })
    }

    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        {
          success: false,
          mode: 'preview',
          error: 'Supabase backend not configured. Use the download/copy option to apply manually, or set NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY and run supabase_tenants_table.sql to enable one-click onboarding.',
        },
        { status: 503 },
      )
    }

    const saved = await insertTenant(cfg, owner_email)
    return NextResponse.json({
      success: true,
      tenant: saved,
      redirect: `/${saved.slug}/dashboard`,
    })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ success: false, error: err.message, mode: 'preview' }, { status: 503 })
    }
    const message = err instanceof Error ? err.message : String(err)
    const status = /already taken|duplicate/i.test(message) ? 409 : 500
    return NextResponse.json({ success: false, error: message }, { status })
  }
}
