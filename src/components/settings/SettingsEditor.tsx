'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTenant, saveTenantOverride, clearTenantOverride, loadTenantOverride } from '@/context/TenantContext'
import { COLORS, ALL_TABS } from '@/lib/constants'
import type { TenantConfig, TabId } from '@/lib/tenant-config'

const TIMEZONES = ['Africa/Cairo', 'Africa/Casablanca', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Beirut', 'Europe/London', 'Europe/Paris', 'UTC']
const CURRENCIES = ['EGP', 'USD', 'EUR', 'GBP', 'SAR', 'AED', 'JOD', 'MAD', 'KWD', 'QAR']
const FONTS = [
  { value: 'Georgia, "Times New Roman", serif',                label: 'Georgia (serif)' },
  { value: '"Helvetica Neue", Helvetica, Arial, sans-serif',   label: 'Helvetica (sans-serif)' },
  { value: '"Playfair Display", Georgia, serif',               label: 'Playfair (display serif)' },
  { value: '"Inter", system-ui, sans-serif',                   label: 'Inter (modern sans)' },
  { value: '"Courier New", monospace',                         label: 'Courier (monospace)' },
]

type Section = 'profile' | 'brand' | 'tabs'

export default function SettingsEditor() {
  const tenant = useTenant()
  const [s, setS] = useState<TenantConfig>(tenant)
  const [section, setSection] = useState<Section>('profile')
  const [saved, setSaved] = useState(false)
  const [hasOverride, setHasOverride] = useState(false)

  useEffect(() => { setHasOverride(Boolean(loadTenantOverride(tenant.slug))) }, [tenant.slug])

  function save() {
    saveTenantOverride(s)
    setSaved(true)
    setHasOverride(true)
    setTimeout(() => { if (typeof window !== 'undefined') window.location.reload() }, 700)
  }

  function reset() {
    if (!confirm('Reset branding to the built-in defaults?')) return
    clearTenantOverride(tenant.slug)
    if (typeof window !== 'undefined') window.location.reload()
  }

  const NAV: { id: Section; label: string; icon: string }[] = [
    { id: 'profile', label: 'Profile', icon: '👤' },
    { id: 'brand',   label: 'Brand',   icon: '🎨' },
    { id: 'tabs',    label: 'Tabs',    icon: '🗂' },
  ]

  return (
    <div style={{ minHeight: '100vh', background: COLORS.bg }}>
      <header style={{ background: COLORS.primary, padding: '18px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <Link href="/" style={{ color: '#cbd5e1', fontSize: 12, textDecoration: 'none' }}>← Back to dashboard</Link>
          <h1 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 700, color: '#f8fafc' }}>
            Settings <span style={{ color: COLORS.accent, fontWeight: 400 }}>· {tenant.name}</span>
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {saved && <span style={{ color: '#22c55e', fontSize: 12, fontWeight: 600 }}>✓ Saved — reloading…</span>}
          {hasOverride && (
            <button onClick={reset} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #334155', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', fontSize: 12 }}>Reset to defaults</button>
          )}
          <button onClick={save} style={{ padding: '10px 20px', borderRadius: 8, border: 'none', background: COLORS.accent, color: COLORS.primary, cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>Save changes</button>
        </div>
      </header>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '32px 24px', display: 'grid', gridTemplateColumns: '200px 1fr', gap: 32 }}>
        <nav style={{ position: 'sticky', top: 24, alignSelf: 'start' }}>
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setSection(n.id)} style={{ width: '100%', textAlign: 'left', padding: '10px 14px', marginBottom: 4, borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600, background: section === n.id ? COLORS.accentFaint : 'transparent', color: section === n.id ? COLORS.text : COLORS.muted, display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>{n.icon}</span><span>{n.label}</span>
            </button>
          ))}
          <div style={{ marginTop: 16, padding: 12, background: '#f1f5f9', borderRadius: 8, fontSize: 11, color: COLORS.muted, lineHeight: 1.5 }}>
            <strong>Connectors &amp; secrets</strong> (WhatsApp, Supabase, confirmation API) are set as environment variables in Vercel — not here.
          </div>
        </nav>

        <main>
          {section === 'profile' && <ProfileSection s={s} setS={setS} />}
          {section === 'brand'   && <BrandSection   s={s} setS={setS} />}
          {section === 'tabs'    && <TabsSection    s={s} setS={setS} />}
        </main>
      </div>
    </div>
  )
}

function ProfileSection({ s, setS }: { s: TenantConfig; setS: (s: TenantConfig) => void }) {
  return (
    <Section title="Profile" desc="Display name, tagline, locale shown in the header.">
      <Field label="Company name"><input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} style={input} /></Field>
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
    <Section title="Brand" desc="Colors and wordmark. Save to repaint the dashboard.">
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
    <Section title="Tabs" desc="Pick which tabs appear in the top bar.">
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

function Section({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <section style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 700 }}>{title}</h2>
      <p style={{ margin: '0 0 20px', color: COLORS.muted, fontSize: 13 }}>{desc}</p>
      {children}
    </section>
  )
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'block', marginBottom: 14, flex: 1 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>{label}</div>
      {children}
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
