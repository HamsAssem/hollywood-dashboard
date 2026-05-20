import Link from 'next/link'

export default function TenantNotFound() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, background: '#0f172a', color: '#f8fafc', fontFamily: 'system-ui, sans-serif', padding: 24, textAlign: 'center' }}>
      <h1 style={{ fontSize: 56, fontWeight: 800, margin: 0 }}>404</h1>
      <p style={{ fontSize: 18, color: '#cbd5e1', maxWidth: 480, margin: 0 }}>
        No dashboard is configured for this slug yet. If this is your company,
        complete the onboarding form to claim it.
      </p>
      <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
        <Link href="/" style={{ padding: '10px 20px', borderRadius: 8, border: '1px solid #334155', background: 'transparent', color: '#f8fafc', textDecoration: 'none', fontSize: 14 }}>Home</Link>
        <Link href="/onboard" style={{ padding: '10px 20px', borderRadius: 8, background: '#d4a04a', color: '#0f172a', textDecoration: 'none', fontSize: 14, fontWeight: 700 }}>Build mine →</Link>
      </div>
    </div>
  )
}
