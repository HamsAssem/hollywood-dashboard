'use client'

import { useEffect, useState } from 'react'
import { COLORS } from '@/lib/constants'
import { useTenant } from '@/context/TenantContext'

export default function PreviewBanner() {
  const tenant = useTenant()
  const [show, setShow] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const hasPublic =
      Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    const usesSupabase = Object.values(tenant.connectors).some((c) => c?.kind === 'supabase')
    setShow(!hasPublic && usesSupabase)
  }, [tenant])

  if (!show || dismissed) return null

  return (
    <div
      style={{
        background: COLORS.accentFaint,
        borderBottom: `1px solid ${COLORS.accent}`,
        color: '#4a3818',
        fontSize: 12,
        padding: '8px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <span>
        <strong style={{ color: COLORS.accent }}>Preview mode</strong>
        {' — '}
        Supabase env vars are not set, so tabs show empty data. Fill in
        <code style={{ background: '#fff', padding: '1px 6px', borderRadius: 4, margin: '0 4px', fontFamily: 'monospace' }}>.env.local</code>
        and restart{' '}
        <code style={{ background: '#fff', padding: '1px 6px', borderRadius: 4, fontFamily: 'monospace' }}>npm run dev</code>.
      </span>
      <button onClick={() => setDismissed(true)} style={{ background: 'transparent', border: 'none', color: '#4a3818', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 0 }} aria-label="Dismiss">×</button>
    </div>
  )
}
