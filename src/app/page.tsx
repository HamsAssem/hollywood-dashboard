import Link from 'next/link'
import { COLORS } from '@/lib/constants'
import { tenant } from '@/lib/tenant-config'
import { listTenantSlugs } from '@/lib/tenants'

export default async function HomePage() {
  const slugs = await listTenantSlugs()

  return (
    <div style={{ minHeight: '100vh', background: COLORS.primary, color: '#f8fafc' }}>
      <header
        style={{
          padding: '24px 48px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: `1px solid ${COLORS.primaryDeep}`,
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 18, letterSpacing: '0.5px' }}>
          <span style={{ color: COLORS.accent }}>●</span>{' '}
          <span style={{ color: '#f8fafc' }}>Dashboard</span>
          <span style={{ color: COLORS.accent }}>Forge</span>
        </span>
        <nav style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
          <Link href="/dashboard" style={{ color: '#cbd5e1', fontSize: 14, textDecoration: 'none' }}>
            See live demo
          </Link>
          <Link href="/onboard" style={{ background: COLORS.accent, color: COLORS.primary, padding: '8px 18px', borderRadius: 8, fontWeight: 600, fontSize: 14, textDecoration: 'none' }}>
            Get started →
          </Link>
        </nav>
      </header>

      <section style={{ padding: '96px 48px 64px', textAlign: 'center', maxWidth: 880, margin: '0 auto' }}>
        <p style={{ color: COLORS.accent, fontSize: 13, fontWeight: 600, letterSpacing: '2px', marginBottom: 16 }}>
          OPERATIONAL DASHBOARDS, MINUTES NOT WEEKS
        </p>
        <h1 style={{ fontSize: 56, fontWeight: 800, lineHeight: 1.1, margin: 0, color: '#f8fafc' }}>
          Your clinic&apos;s command center,
          <br />
          <span style={{ color: COLORS.accent, fontFamily: 'Georgia, "Times New Roman", serif', fontStyle: 'italic' }}>
            branded, configured, ready.
          </span>
        </h1>
        <p style={{ fontSize: 18, color: '#cbd5e1', lineHeight: 1.6, marginTop: 24, maxWidth: 640, marginLeft: 'auto', marginRight: 'auto' }}>
          Campaigns, inbox, and appointments in one tab bar. Fill in a short form, connect your existing REST API,
          and your dashboard is live with your colors, logo, and timezone.
        </p>
        <div style={{ marginTop: 40, display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/onboard" style={{ background: COLORS.accent, color: COLORS.primary, padding: '14px 28px', borderRadius: 10, fontWeight: 700, fontSize: 15, textDecoration: 'none', boxShadow: '0 2px 12px rgba(0,0,0,0.3)' }}>
            Build my dashboard
          </Link>
          <Link href="/dashboard" style={{ background: 'transparent', color: '#f8fafc', padding: '14px 28px', borderRadius: 10, fontWeight: 600, fontSize: 15, textDecoration: 'none', border: `1px solid ${COLORS.primaryDeep}` }}>
            See {tenant.name} demo
          </Link>
        </div>
      </section>

      <section style={{ padding: '64px 48px 96px', maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 32 }}>
          {[
            { icon: '📢', title: 'Campaigns',       text: 'WhatsApp broadcast campaigns with analytics, attribution, and audience filters.' },
            { icon: '📬', title: 'Unified inbox',   text: 'WhatsApp, Instagram, and Messenger conversations in one place. Staff handoff, AI replies optional.' },
            { icon: '📅', title: 'Appointments',    text: 'Bookings created through chat. Status updates, branch filters, patient search.' },
            { icon: '🎨', title: 'Your brand',      text: 'Pick two colors and a wordmark font. The dashboard rebrands itself instantly.' },
            { icon: '🔌', title: 'Any REST API',    text: 'Point at your existing booking system. Map their field names to ours via a simple form.' },
            { icon: '⚡', title: 'Ready in minutes', text: 'No code, no deployment to babysit. Fill the form, get a configured dashboard.' },
          ].map((f) => (
            <div key={f.title} style={{ padding: 24, borderRadius: 12, background: COLORS.primaryDeep, border: '1px solid #2a3450' }}>
              <div style={{ fontSize: 32, marginBottom: 12 }}>{f.icon}</div>
              <h3 style={{ fontSize: 18, fontWeight: 700, color: COLORS.accent, margin: '0 0 8px' }}>{f.title}</h3>
              <p style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.6, margin: 0 }}>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Existing tenant gallery */}
      {slugs.length > 0 && (
        <section style={{ padding: '0 48px 64px', maxWidth: 1100, margin: '0 auto' }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 16px' }}>
            Live tenant dashboards
          </h2>
          <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
            Each slug below routes to a fully branded dashboard at <code style={{ color: COLORS.accent }}>/{'<slug>'}/dashboard</code>.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {slugs.map((slug) => (
              <Link key={slug} href={`/${slug}/dashboard`} style={{ padding: '10px 18px', borderRadius: 8, background: COLORS.primaryDeep, color: '#f8fafc', textDecoration: 'none', border: '1px solid #2a3450', fontSize: 14, fontFamily: 'monospace' }}>
                /{slug}/dashboard →
              </Link>
            ))}
          </div>
        </section>
      )}

      <footer style={{ padding: '24px 48px', textAlign: 'center', color: '#64748b', fontSize: 12, borderTop: `1px solid ${COLORS.primaryDeep}` }}>
        Built with the dashboard that powers {tenant.name}.
      </footer>
    </div>
  )
}
