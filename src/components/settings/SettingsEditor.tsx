'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTenant, saveTenantOverride, clearTenantOverride, loadTenantOverride } from '@/context/TenantContext'
import { COLORS, ALL_TABS } from '@/lib/constants'
import type { TenantConfig, ConnectorConfig, TabId, RestConnectorConfig } from '@/lib/tenant-config'

const TIMEZONES = ['Africa/Cairo', 'Africa/Casablanca', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Beirut', 'Europe/London', 'Europe/Paris', 'UTC']
const CURRENCIES = ['EGP', 'USD', 'EUR', 'GBP', 'SAR', 'AED', 'JOD', 'MAD', 'KWD', 'QAR']
const FONTS = [
  { value: 'Georgia, "Times New Roman", serif',                label: 'Georgia (serif)' },
  { value: '"Helvetica Neue", Helvetica, Arial, sans-serif',   label: 'Helvetica (sans-serif)' },
  { value: '"Playfair Display", Georgia, serif',               label: 'Playfair (display serif)' },
  { value: '"Inter", system-ui, sans-serif',                   label: 'Inter (modern sans)' },
  { value: '"Courier New", monospace',                         label: 'Courier (monospace)' },
]

type Section = 'profile' | 'brand' | 'tabs' | 'connectors'
type SaveStatus = { kind: 'idle' } | { kind: 'saving' } | { kind: 'db' } | { kind: 'local' } | { kind: 'reserved' } | { kind: 'error'; message: string }

export default function SettingsEditor() {
  const tenant = useTenant()
  const [s, setS] = useState<TenantConfig>(tenant)
  const [section, setSection] = useState<Section>('profile')
  const [status, setStatus] = useState<SaveStatus>({ kind: 'idle' })
  const [hasOverride, setHasOverride] = useState(false)

  useEffect(() => { setHasOverride(Boolean(loadTenantOverride(tenant.slug))) }, [tenant.slug])

  /**
   * Save flow: try the DB first via PATCH /api/tenants/[slug]. On 200, clear
   * any localStorage override (DB is authoritative) and reload. On 503 or
   * "reserved" responses, fall back to localStorage so preview mode still
   * works for the built-in tenants and when Supabase isn't wired up.
   */
  async function save() {
    setStatus({ kind: 'saving' })
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(tenant.slug)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(s),
      })
      const json = await res.json()
      if (res.ok && json.success) {
        clearTenantOverride(tenant.slug) // DB wins; drop any stale local copy
        setStatus({ kind: 'db' })
        setTimeout(() => { if (typeof window !== 'undefined') window.location.reload() }, 700)
        return
      }
      if (res.status === 503 || json.mode === 'preview') {
        saveTenantOverride(s)
        setStatus({ kind: 'local' })
        setHasOverride(true)
        setTimeout(() => { if (typeof window !== 'undefined') window.location.reload() }, 700)
        return
      }
      if (res.status === 403) {
        // Built-in tenants can't be edited via API — but we still let the
        // user preview their changes locally.
        saveTenantOverride(s)
        setStatus({ kind: 'reserved' })
        setHasOverride(true)
        setTimeout(() => { if (typeof window !== 'undefined') window.location.reload() }, 700)
        return
      }
      setStatus({ kind: 'error', message: json.error ?? 'Save failed' })
    } catch (e) {
      // Network error — fall back to local
      saveTenantOverride(s)
      setStatus({ kind: 'local' })
      setHasOverride(true)
      setTimeout(() => { if (typeof window !== 'undefined') window.location.reload() }, 700)
    }
  }

  function reset() {
    if (!confirm('Reset to the saved version? Local edits will be discarded.')) return
    clearTenantOverride(tenant.slug)
    if (typeof window !== 'undefined') window.location.reload()
  }

  const NAV: { id: Section; label: string; icon: string }[] = [
    { id: 'profile',    label: 'Profile',    icon: '👤' },
    { id: 'brand',      label: 'Brand',      icon: '🎨' },
    { id: 'tabs',       label: 'Tabs',       icon: '🗂' },
    { id: 'connectors', label: 'Connectors', icon: '🔌' },
  ]

  const flash = renderFlash(status)

  return (
    <div style={{ minHeight: '100vh', background: COLORS.bg }}>
      <header style={{ background: COLORS.primary, padding: '18px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <Link href={`/${tenant.slug}/dashboard`} style={{ color: '#cbd5e1', fontSize: 12, textDecoration: 'none' }}>← Back to dashboard</Link>
          <h1 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 700, color: '#f8fafc' }}>
            Settings <span style={{ color: COLORS.accent, fontWeight: 400 }}>· {tenant.name}</span>
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {flash}
          {hasOverride && (
            <button onClick={reset} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #334155', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', fontSize: 12 }}>Reset local edits</button>
          )}
          <button onClick={save} disabled={status.kind === 'saving'} style={{ padding: '10px 20px', borderRadius: 8, border: 'none', background: COLORS.accent, color: COLORS.primary, cursor: status.kind === 'saving' ? 'wait' : 'pointer', fontWeight: 700, fontSize: 13, opacity: status.kind === 'saving' ? 0.6 : 1 }}>
            {status.kind === 'saving' ? '⏳ Saving...' : 'Save changes'}
          </button>
        </div>
      </header>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 24px', display: 'grid', gridTemplateColumns: '220px 1fr', gap: 32 }}>
        <nav style={{ position: 'sticky', top: 24, alignSelf: 'start' }}>
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setSection(n.id)} style={{ width: '100%', textAlign: 'left', padding: '10px 14px', marginBottom: 4, borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600, background: section === n.id ? COLORS.accentFaint : 'transparent', color: section === n.id ? COLORS.text : COLORS.muted, display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>{n.icon}</span><span>{n.label}</span>
            </button>
          ))}
          {hasOverride && (
            <div style={{ marginTop: 16, padding: 12, background: COLORS.accentFaint, borderRadius: 8, fontSize: 11, color: '#4a3818', lineHeight: 1.5 }}>
              <strong>Local edits active.</strong> Saved to your browser. They&apos;ll be replaced if a Save succeeds against the database.
            </div>
          )}
        </nav>

        <main>
          {section === 'profile'    && <ProfileSection    s={s} setS={setS} />}
          {section === 'brand'      && <BrandSection      s={s} setS={setS} />}
          {section === 'tabs'       && <TabsSection       s={s} setS={setS} />}
          {section === 'connectors' && <ConnectorsSection s={s} setS={setS} />}
        </main>
      </div>
    </div>
  )
}

function renderFlash(status: SaveStatus) {
  if (status.kind === 'idle' || status.kind === 'saving') return null
  const messages: Record<Exclude<SaveStatus['kind'], 'idle' | 'saving' | 'error'>, { color: string; label: string }> = {
    db:       { color: '#22c55e', label: '✓ Saved to database — reloading…' },
    local:    { color: '#d4a04a', label: 'ℹ Backend not configured — saved to browser only.' },
    reserved: { color: '#d4a04a', label: 'ℹ Built-in tenant — saved as local override.' },
  }
  if (status.kind === 'error') return <span style={{ color: '#ef4444', fontSize: 12, fontWeight: 600 }}>✗ {status.message}</span>
  const m = messages[status.kind]
  return <span style={{ color: m.color, fontSize: 12, fontWeight: 600 }}>{m.label}</span>
}

// ─── Sections (unchanged from previous version) ───────────────────────────
function ProfileSection({ s, setS }: { s: TenantConfig; setS: (s: TenantConfig) => void }) {
  return (
    <Section title="Profile" desc="Display name, tagline, locale.">
      <Field label="Company name"><input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} style={input} /></Field>
      <Field label="Slug (read-only)" help="The URL segment for your dashboard."><input value={s.slug} disabled style={{ ...input, background: '#f1f5f9', color: COLORS.muted, fontFamily: 'monospace' }} /></Field>
      <Field label="Tagline"><input value={s.tagline ?? ''} onChange={(e) => setS({ ...s, tagline: e.target.value })} placeholder="Command Center" style={input} /></Field>
      <Row>
        <Field label="Timezone">
          <select value={s.locale.timezone} onChange={(e) => setS({ ...s, locale: { ...s.locale, timezone: e.target.value } })} style={input}>
            {TIMEZONES.map((tz) => <option key={tz}>{tz}</option>)}
          </select>
        </Field>
        <Field label="Currency">
          <select value={s.locale.currency} onChange={(e) => setS({ ...s, locale: { ...s.locale, currency: e.target.value } })} style={input}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
      </Row>
    </Section>
  )
}

function BrandSection({ s, setS }: { s: TenantConfig; setS: (s: TenantConfig) => void }) {
  const update = (k: keyof TenantConfig['brand'], v: string | boolean) => setS({ ...s, brand: { ...s.brand, [k]: v } })
  return (
    <Section title="Brand" desc="Colors and wordmark. Save to see the dashboard repaint.">
      <ColorRow label="Primary (header background)"  value={s.brand.primary}     onChange={(v) => update('primary', v)} />
      <ColorRow label="Primary deep (active state)"  value={s.brand.primaryDeep} onChange={(v) => update('primaryDeep', v)} />
      <ColorRow label="Accent (CTAs, highlights)"    value={s.brand.accent}      onChange={(v) => update('accent', v)} />
      <ColorRow label="Accent soft (hover)"          value={s.brand.accentSoft}  onChange={(v) => update('accentSoft', v)} />
      <ColorRow label="Accent faint (banner bg)"     value={s.brand.accentFaint} onChange={(v) => update('accentFaint', v)} />
      <Field label="Wordmark font">
        <select value={s.brand.wordmarkFont ?? FONTS[0].value} onChange={(e) => update('wordmarkFont', e.target.value)} style={input}>
          {FONTS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </Field>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: 13 }}>
        <input type="checkbox" checked={s.brand.wordmarkItalic !== false} onChange={(e) => update('wordmarkItalic', e.target.checked)} />
        Italic wordmark
      </label>
    </Section>
  )
}

function TabsSection({ s, setS }: { s: TenantConfig; setS: (s: TenantConfig) => void }) {
  const toggle = (id: TabId) => { const has = s.tabs.includes(id); setS({ ...s, tabs: has ? s.tabs.filter((t) => t !== id) : [...s.tabs, id] }) }
  return (
    <Section title="Tabs" desc="Pick which tabs appear in your top bar.">
      {ALL_TABS.map((t) => {
        const on = s.tabs.includes(t.id)
        return (
          <label key={t.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 14, marginBottom: 8, borderRadius: 10, border: `2px solid ${on ? COLORS.accent : '#e2e8f0'}`, background: on ? COLORS.accentFaint : '#fff', cursor: 'pointer' }}>
            <input type="checkbox" checked={on} onChange={() => toggle(t.id)} />
            <span style={{ fontSize: 22 }}>{t.icon}</span>
            <strong style={{ fontSize: 14 }}>{t.label}</strong>
          </label>
        )
      })}
    </Section>
  )
}

function ConnectorsSection({ s, setS }: { s: TenantConfig; setS: (s: TenantConfig) => void }) {
  const update = (tab: TabId, patch: Partial<RestConnectorConfig> & { kind?: ConnectorConfig['kind'] }) => {
    const existing = s.connectors[tab]
    setS({ ...s, connectors: { ...s.connectors, [tab]: { ...(existing ?? {}), ...patch } as ConnectorConfig } })
  }
  return (
    <Section title="Connectors" desc="Where does each tab's data come from? Bearer tokens stay server-side.">
      {s.tabs.length === 0 && (<div style={{ padding: 16, background: '#fef3c7', borderRadius: 8, color: '#78350f', fontSize: 13 }}>Enable at least one tab first.</div>)}
      {s.tabs.map((tab) => {
        // Cast loosely so TypeScript doesn't narrow `kind` to 'rest' only
        // (we render different markup for 'supabase' and 'mock' too).
        const c = (s.connectors[tab] ?? { kind: 'mock' }) as {
          kind: ConnectorConfig['kind']
          baseUrl?: string
          listPath?: string
          updatePath?: string
          authToken?: string
        }
        return (
          <div key={tab} style={{ padding: 16, marginBottom: 16, border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 15, textTransform: 'capitalize' }}>{tab}</strong>
              <select value={c.kind} onChange={(e) => {
                const kind = e.target.value as ConnectorConfig['kind']
                if (kind === 'rest') update(tab, { kind, baseUrl: c.baseUrl ?? '', listPath: c.listPath ?? `/v1/${tab}`, updatePath: c.updatePath ?? `/v1/${tab}/{id}` })
                else update(tab, { kind } as never)
              }} style={{ ...input, width: 180, marginBottom: 0 }}>
                <option value="rest">REST API</option>
                <option value="supabase">Supabase</option>
                <option value="mock">Mock data</option>
              </select>
            </div>
            {c.kind === 'rest' && (
              <>
                <Field label="Base URL"><input value={c.baseUrl ?? ''} onChange={(e) => update(tab, { baseUrl: e.target.value })} placeholder="https://api.your-clinic.com" style={input} /></Field>
                <Field label="List path"><input value={c.listPath ?? ''} onChange={(e) => update(tab, { listPath: e.target.value })} placeholder={`/v1/${tab}`} style={{ ...input, fontFamily: 'monospace' }} /></Field>
                {tab === 'appointments' && (<Field label="Update path"><input value={c.updatePath ?? ''} onChange={(e) => update(tab, { updatePath: e.target.value })} placeholder={`/v1/${tab}/{id}`} style={{ ...input, fontFamily: 'monospace' }} /></Field>)}
                <Field label="Bearer token (kept server-side)"><input type="password" value={c.authToken ?? ''} onChange={(e) => update(tab, { authToken: e.target.value })} placeholder="sk_..." style={{ ...input, fontFamily: 'monospace' }} /></Field>
              </>
            )}
            {c.kind === 'supabase' && (<p style={{ fontSize: 13, color: COLORS.muted, margin: 0 }}>Uses your Supabase connection. Table name and realtime channel are managed via the underlying connector type — edit code-side for now.</p>)}
            {c.kind === 'mock' && (<p style={{ fontSize: 13, color: COLORS.muted, margin: 0 }}>Renders sample rows so you can demo this tab. Swap to REST when your API is ready.</p>)}
          </div>
        )
      })}
    </Section>
  )
}

function Section({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <section style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 700 }}>{title}</h2>
      <p style={{ margin: '0 0 20px', color: COLORS.muted, fontSize: 13 }}>{desc}</p>
      {children}
    </section>
  )
}
function Field({ label, children, help }: { label: string; children: React.ReactNode; help?: string }) {
  return (
    <label style={{ display: 'block', marginBottom: 14, flex: 1 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>{label}</div>
      {children}
      {help && <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 4 }}>{help}</div>}
    </label>
  )
}
function Row({ children }: { children: React.ReactNode }) { return <div style={{ display: 'flex', gap: 16 }}>{children}</div> }

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 44, height: 36, border: '1px solid #cbd5e1', borderRadius: 6, padding: 2, background: '#fff' }} />
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 110, padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, outline: 'none', fontFamily: 'monospace', background: '#fff' }} />
      <span style={{ fontSize: 13, color: COLORS.text, fontWeight: 500 }}>{label}</span>
    </div>
  )
}
const input: React.CSSProperties = { width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 14, outline: 'none', marginBottom: 0, background: '#fff' }
