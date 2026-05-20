'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import HeaderPreview from '@/components/onboard/HeaderPreview'
import {
  EMPTY_WIZARD,
  slugify,
  toTenantFile,
  wizardToTenantConfig,
  TIMEZONES,
  CURRENCIES,
  FONTS,
  type WizardState,
} from '@/components/onboard/types'
import type { TabId } from '@/lib/tenant-config'

const LS_KEY = 'hollywood-dashboard:wizard-draft'

const STEPS = [
  { id: 1, label: 'Company' },
  { id: 2, label: 'Brand colors' },
  { id: 3, label: 'Tabs' },
  { id: 4, label: 'Connectors' },
  { id: 5, label: 'Review' },
]

type SlugCheck = { status: 'idle' | 'checking' | 'available' | 'taken' | 'reserved' | 'invalid' | 'preview'; message?: string }

export default function OnboardPage() {
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [s, setS] = useState<WizardState>(EMPTY_WIZARD)
  const [hydrated, setHydrated] = useState(false)
  const [slugCheck, setSlugCheck] = useState<SlugCheck>({ status: 'idle' })
  const [submitting, setSubmitting] = useState(false)
  const [submitMode, setSubmitMode] = useState<'idle' | 'success' | 'preview' | 'error'>('idle')
  const [submitMsg, setSubmitMsg] = useState<string>('')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Load any saved draft on mount. Merge with EMPTY_WIZARD so any newly-added
  // fields (e.g. owner_email) get a sensible default instead of becoming
  // `undefined` — which would crash controlled inputs.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY)
      if (raw) {
        const loaded = JSON.parse(raw) as Partial<WizardState>
        setS({
          ...EMPTY_WIZARD,
          ...loaded,
          brand:      { ...EMPTY_WIZARD.brand,      ...(loaded.brand ?? {}) },
          locale:     { ...EMPTY_WIZARD.locale,     ...(loaded.locale ?? {}) },
          features:   { ...EMPTY_WIZARD.features,   ...(loaded.features ?? {}) },
          connectors: { ...EMPTY_WIZARD.connectors, ...(loaded.connectors ?? {}) },
        })
      }
    } catch {}
    setHydrated(true)
  }, [])

  // Persist on every change
  useEffect(() => {
    if (!hydrated) return
    try { localStorage.setItem(LS_KEY, JSON.stringify(s)) } catch {}
  }, [s, hydrated])

  // Debounced slug availability check
  useEffect(() => {
    if (!s.slug) { setSlugCheck({ status: 'idle' }); return }
    if (debounceRef.current) clearTimeout(debounceRef.current)
    setSlugCheck({ status: 'checking' })
    debounceRef.current = setTimeout(() => {
      fetch(`/api/tenants/check-slug?slug=${encodeURIComponent(s.slug)}`)
        .then((r) => r.json())
        .then((d: { available: boolean; reason?: string; mode?: string }) => {
          if (!d.available) {
            const map: Record<string, SlugCheck> = {
              taken:    { status: 'taken',    message: 'That slug is already taken — try another.' },
              reserved: { status: 'reserved', message: 'That slug is reserved (built-in tenant).' },
              invalid:  { status: 'invalid',  message: 'Lowercase letters, digits and dashes only, 2–48 chars.' },
            }
            setSlugCheck(map[d.reason ?? 'invalid'] ?? { status: 'taken', message: 'Unavailable.' })
          } else if (d.mode === 'preview') {
            setSlugCheck({ status: 'preview', message: 'OK — backend not configured, real check on submit.' })
          } else {
            setSlugCheck({ status: 'available', message: 'Available' })
          }
        })
        .catch(() => setSlugCheck({ status: 'idle' }))
    }, 400)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [s.slug])

  const tenantFile = useMemo(() => toTenantFile(s), [s])
  const canSubmit = Boolean(s.name && s.slug && slugCheck.status !== 'taken' && slugCheck.status !== 'reserved' && slugCheck.status !== 'invalid' && s.tabs.length > 0)

  async function submitToBackend() {
    setSubmitting(true); setSubmitMode('idle'); setSubmitMsg('')
    try {
      const res = await fetch('/api/tenants/onboard', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tenant: wizardToTenantConfig(s), owner_email: s.owner_email || undefined }),
      })
      const json = await res.json()
      if (res.ok && json.success) {
        try { localStorage.removeItem(LS_KEY) } catch {}
        setSubmitMode('success'); setSubmitMsg('Tenant saved — redirecting to your dashboard...')
        setTimeout(() => router.push(json.redirect as string), 800)
        return
      }
      if (res.status === 503 || json.mode === 'preview') {
        setSubmitMode('preview')
        setSubmitMsg(json.error ?? 'Backend not configured — use Download or Copy below to apply manually.')
        return
      }
      setSubmitMode('error'); setSubmitMsg(json.error ?? 'Onboarding failed.')
    } catch (e) {
      setSubmitMode('error'); setSubmitMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#1e293b' }}>
      <header style={{ background: s.brand.primary, padding: '18px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#f8fafc', flexWrap: 'wrap', gap: 12 }}>
        <Link href="/" style={{ color: '#f8fafc', textDecoration: 'none', fontWeight: 700, fontSize: 16 }}>
          <span style={{ color: s.brand.accent }}>●</span> Dashboard Forge
        </Link>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: '#cbd5e1', flexWrap: 'wrap' }}>
          {STEPS.map((st, i) => (
            <div key={st.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 22, height: 22, borderRadius: '50%', background: step >= st.id ? s.brand.accent : '#334155', color: step >= st.id ? s.brand.primary : '#cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11 }}>{st.id}</div>
              <span style={{ color: step >= st.id ? '#f8fafc' : '#94a3b8' }}>{st.label}</span>
              {i < STEPS.length - 1 && <span style={{ color: '#475569' }}>→</span>}
            </div>
          ))}
        </div>
      </header>

      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 24px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32 }}>
        <div>
          {step === 1 && <Step1 s={s} setS={setS} slugCheck={slugCheck} />}
          {step === 2 && <Step2 s={s} setS={setS} />}
          {step === 3 && <Step3 s={s} setS={setS} />}
          {step === 4 && <Step4 s={s} setS={setS} />}
          {step === 5 && (
            <Step5
              s={s}
              tenantFile={tenantFile}
              canSubmit={canSubmit}
              submitting={submitting}
              submitMode={submitMode}
              submitMsg={submitMsg}
              onSubmit={submitToBackend}
            />
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 32, gap: 12 }}>
            <button onClick={() => setStep((p) => Math.max(1, p - 1))} disabled={step === 1} style={{ padding: '10px 20px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', fontWeight: 600, fontSize: 14, cursor: step === 1 ? 'not-allowed' : 'pointer', opacity: step === 1 ? 0.5 : 1 }}>← Back</button>
            {step < STEPS.length ? (
              <button
                onClick={() => setStep((p) => p + 1)}
                disabled={step === 1 && (!s.name || slugCheck.status === 'taken' || slugCheck.status === 'reserved' || slugCheck.status === 'invalid')}
                style={{ padding: '10px 20px', borderRadius: 8, border: 'none', background: s.brand.accent, color: s.brand.primary, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}
              >Next →</button>
            ) : (
              <button onClick={() => { try { localStorage.removeItem(LS_KEY) } catch {}; setS(EMPTY_WIZARD); setStep(1); setSubmitMode('idle') }} style={{ padding: '10px 20px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#64748b', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>Start over</button>
            )}
          </div>
        </div>

        <div style={{ position: 'sticky', top: 24, alignSelf: 'start' }}>
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Live preview</div>
          <HeaderPreview s={s} />
        </div>
      </main>
    </div>
  )
}

// ─── Step 1: Company + slug check + email ─────────────────────────────────
function Step1({ s, setS, slugCheck }: { s: WizardState; setS: (s: WizardState) => void; slugCheck: SlugCheck }) {
  const color = slugCheck.status === 'available' || slugCheck.status === 'preview' ? '#059669' : slugCheck.status === 'checking' ? '#64748b' : '#dc2626'
  return (
    <section>
      <h2 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>Tell us about your clinic</h2>
      <p style={{ color: '#64748b', margin: '0 0 24px', fontSize: 14 }}>This is what we&apos;ll use on your dashboard header and inside the URL.</p>

      <Field label="Company name" required>
        <input value={s.name} onChange={(e) => { const name = e.target.value; setS({ ...s, name, slug: s.slug || slugify(name) }) }} placeholder="My Clinic" style={fieldStyle} />
      </Field>

      <Field label="URL slug" help="Your dashboard will live at /<slug>/dashboard.">
        <input value={s.slug} onChange={(e) => setS({ ...s, slug: slugify(e.target.value) })} placeholder="my-clinic" style={{ ...fieldStyle, fontFamily: 'monospace' }} />
        {s.slug && slugCheck.status !== 'idle' && (
          <div style={{ marginTop: -10, marginBottom: 12, fontSize: 12, color, display: 'flex', alignItems: 'center', gap: 6 }}>
            {slugCheck.status === 'checking' && '⏳ Checking...'}
            {slugCheck.status === 'available' && '✓ ' + (slugCheck.message ?? 'Available')}
            {slugCheck.status === 'preview' && 'ℹ ' + (slugCheck.message ?? 'OK')}
            {(slugCheck.status === 'taken' || slugCheck.status === 'reserved' || slugCheck.status === 'invalid') && '✗ ' + (slugCheck.message ?? 'Unavailable')}
          </div>
        )}
      </Field>

      <Field label="Owner email" help="So we can reach you about the dashboard. Optional today, required when auth is added.">
        <input type="email" value={s.owner_email ?? ''} onChange={(e) => setS({ ...s, owner_email: e.target.value })} placeholder="you@your-clinic.com" style={fieldStyle} />
      </Field>

      <Field label="Tagline (shown next to the name)">
        <input value={s.tagline} onChange={(e) => setS({ ...s, tagline: e.target.value })} placeholder="Command Center" style={fieldStyle} />
      </Field>

      <Field label="Timezone">
        <select value={s.locale.timezone} onChange={(e) => setS({ ...s, locale: { ...s.locale, timezone: e.target.value } })} style={fieldStyle}>
          {TIMEZONES.map((tz) => <option key={tz}>{tz}</option>)}
        </select>
      </Field>

      <Field label="Currency">
        <select value={s.locale.currency} onChange={(e) => setS({ ...s, locale: { ...s.locale, currency: e.target.value } })} style={fieldStyle}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
    </section>
  )
}

// ─── Step 2: Brand colors ─────────────────────────────────────────────────
function Step2({ s, setS }: { s: WizardState; setS: (s: WizardState) => void }) {
  const update = (k: keyof WizardState['brand'], v: string | boolean) => setS({ ...s, brand: { ...s.brand, [k]: v } })
  return (
    <section>
      <h2 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>Pick your brand colors</h2>
      <p style={{ color: '#64748b', margin: '0 0 24px', fontSize: 14 }}>Two main colors plus three helpers. The preview on the right updates live.</p>
      <ColorRow label="Primary (header background)"  value={s.brand.primary}     onChange={(v) => update('primary', v)} />
      <ColorRow label="Primary deep (active state)" value={s.brand.primaryDeep} onChange={(v) => update('primaryDeep', v)} />
      <ColorRow label="Accent (CTAs, highlights)"   value={s.brand.accent}      onChange={(v) => update('accent', v)} />
      <ColorRow label="Accent soft (hover)"         value={s.brand.accentSoft}  onChange={(v) => update('accentSoft', v)} />
      <ColorRow label="Accent faint (banner bg)"    value={s.brand.accentFaint} onChange={(v) => update('accentFaint', v)} />
      <Field label="Wordmark font">
        <select value={s.brand.wordmarkFont} onChange={(e) => update('wordmarkFont', e.target.value)} style={fieldStyle}>
          {FONTS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </Field>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 14 }}>
        <input type="checkbox" checked={s.brand.wordmarkItalic} onChange={(e) => update('wordmarkItalic', e.target.checked)} />
        Italic wordmark
      </label>
    </section>
  )
}

// ─── Step 3: Tabs ─────────────────────────────────────────────────────────
function Step3({ s, setS }: { s: WizardState; setS: (s: WizardState) => void }) {
  const TAB_OPTIONS: { id: TabId; label: string; icon: string; desc: string }[] = [
    { id: 'campaigns',    icon: '📢', label: 'Campaigns',    desc: 'WhatsApp broadcasts with analytics & attribution.' },
    { id: 'inbox',        icon: '📬', label: 'Inbox',        desc: 'WhatsApp, Instagram and Messenger conversations.' },
    { id: 'appointments', icon: '📅', label: 'Appointments', desc: 'Bookings table with status, search & filters.' },
  ]
  const toggle = (id: TabId) => { const has = s.tabs.includes(id); setS({ ...s, tabs: has ? s.tabs.filter((t) => t !== id) : [...s.tabs, id] }) }
  return (
    <section>
      <h2 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>Which tabs do you need?</h2>
      <p style={{ color: '#64748b', margin: '0 0 24px', fontSize: 14 }}>Untick any you don&apos;t use. You can change these any time from Settings.</p>
      {TAB_OPTIONS.map((t) => {
        const on = s.tabs.includes(t.id)
        return (
          <label key={t.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: 16, marginBottom: 10, borderRadius: 10, border: `2px solid ${on ? s.brand.accent : '#e2e8f0'}`, background: on ? s.brand.accentFaint : '#fff', cursor: 'pointer' }}>
            <input type="checkbox" checked={on} onChange={() => toggle(t.id)} style={{ marginTop: 4 }} />
            <div style={{ fontSize: 22 }}>{t.icon}</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{t.label}</div>
              <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{t.desc}</div>
            </div>
          </label>
        )
      })}
    </section>
  )
}

// ─── Step 4: Connectors ───────────────────────────────────────────────────
function Step4({ s, setS }: { s: WizardState; setS: (s: WizardState) => void }) {
  const updateConn = (tab: TabId, patch: Record<string, unknown>) => {
    const existing = s.connectors[tab]
    setS({ ...s, connectors: { ...s.connectors, [tab]: { ...(existing ?? {}), ...patch } as never } })
  }
  return (
    <section>
      <h2 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>Connect your data</h2>
      <p style={{ color: '#64748b', margin: '0 0 24px', fontSize: 14 }}>For each tab, point at your existing REST API or use mock data while you build out the backend.</p>
      {s.tabs.length === 0 && (<div style={{ padding: 16, background: '#fef3c7', borderRadius: 8, color: '#78350f', fontSize: 13 }}>Go back to step 3 and pick at least one tab.</div>)}
      {s.tabs.map((tab) => {
        const conn = (s.connectors[tab] ?? { kind: 'mock' }) as { kind: string; baseUrl?: string; authToken?: string; listPath?: string; updatePath?: string }
        return (
          <div key={tab} style={{ padding: 16, marginBottom: 16, border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 15, textTransform: 'capitalize' }}>{tab}</strong>
              <select value={conn.kind} onChange={(e) => updateConn(tab, { kind: e.target.value, ...(e.target.value === 'rest' ? { baseUrl: '', listPath: '/v1/' + tab, updatePath: '/v1/' + tab + '/{id}' } : {}) })} style={{ ...fieldStyle, width: 180, marginBottom: 0 }}>
                <option value="rest">REST API</option>
                <option value="mock">Mock data (preview)</option>
              </select>
            </div>
            {conn.kind === 'rest' && (
              <>
                <Field label="API base URL"><input value={conn.baseUrl ?? ''} onChange={(e) => updateConn(tab, { baseUrl: e.target.value })} placeholder="https://api.your-clinic.com" style={fieldStyle} /></Field>
                <Field label="List path"><input value={conn.listPath ?? ''} onChange={(e) => updateConn(tab, { listPath: e.target.value })} placeholder={`/v1/${tab}`} style={{ ...fieldStyle, fontFamily: 'monospace' }} /></Field>
                {tab === 'appointments' && (
                  <Field label="Update path (use {id} placeholder)"><input value={conn.updatePath ?? ''} onChange={(e) => updateConn(tab, { updatePath: e.target.value })} placeholder="/v1/appointments/{id}" style={{ ...fieldStyle, fontFamily: 'monospace' }} /></Field>
                )}
                <Field label="Bearer token (optional — kept server-side)"><input type="password" value={conn.authToken ?? ''} onChange={(e) => updateConn(tab, { authToken: e.target.value })} placeholder="sk_..." style={{ ...fieldStyle, fontFamily: 'monospace' }} /></Field>
              </>
            )}
            {conn.kind === 'mock' && (<p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>Renders 75 sample rows so you can demo the tab. Swap to REST when your backend is ready.</p>)}
          </div>
        )
      })}
    </section>
  )
}

// ─── Step 5: Submit ───────────────────────────────────────────────────────
function Step5({ s, tenantFile, canSubmit, submitting, submitMode, submitMsg, onSubmit }: { s: WizardState; tenantFile: string; canSubmit: boolean; submitting: boolean; submitMode: 'idle' | 'success' | 'preview' | 'error'; submitMsg: string; onSubmit: () => void }) {
  const filename = `${s.slug || 'my-tenant'}.ts`
  const copy = () => navigator.clipboard?.writeText(tenantFile)
  const download = () => {
    const blob = new Blob([tenantFile], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click()
    URL.revokeObjectURL(url)
  }

  const showPreviewFallback = submitMode === 'preview' || submitMode === 'error'

  return (
    <section>
      <h2 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>Review &amp; launch</h2>
      <p style={{ color: '#64748b', margin: '0 0 16px', fontSize: 14 }}>
        Save your tenant. If the backend is wired up, you&apos;ll land on your dashboard immediately.
        Otherwise, drop the generated file into the codebase and switch the active tenant.
      </p>

      {/* Status messages */}
      {submitMode === 'success' && (
        <div style={{ padding: 14, marginBottom: 16, background: '#dcfce7', borderRadius: 8, color: '#166534', fontSize: 13, fontWeight: 600 }}>✓ {submitMsg}</div>
      )}
      {submitMode === 'preview' && (
        <div style={{ padding: 14, marginBottom: 16, background: s.brand.accentFaint, borderRadius: 8, color: '#4a3818', fontSize: 13, borderLeft: `3px solid ${s.brand.accent}` }}>
          <strong>Preview mode.</strong> {submitMsg}
        </div>
      )}
      {submitMode === 'error' && (
        <div style={{ padding: 14, marginBottom: 16, background: '#fee2e2', borderRadius: 8, color: '#991b1b', fontSize: 13 }}>✗ {submitMsg}</div>
      )}

      {/* Primary CTA */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button onClick={onSubmit} disabled={!canSubmit || submitting || submitMode === 'success'} style={{ padding: '12px 20px', borderRadius: 10, border: 'none', background: s.brand.accent, color: s.brand.primary, cursor: !canSubmit || submitting ? 'not-allowed' : 'pointer', fontWeight: 700, fontSize: 14, opacity: !canSubmit || submitting ? 0.5 : 1 }}>
          {submitting ? '⏳ Saving...' : submitMode === 'success' ? '✓ Saved' : '🚀 Save & open my dashboard'}
        </button>
        {showPreviewFallback && (
          <>
            <button onClick={copy} style={{ padding: '12px 18px', borderRadius: 10, border: `1px solid ${s.brand.accent}`, background: s.brand.accentFaint, color: '#1e293b', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>📋 Copy config</button>
            <button onClick={download} style={{ padding: '12px 18px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>⬇ Download {filename}</button>
          </>
        )}
      </div>

      {!canSubmit && (
        <p style={{ fontSize: 12, color: '#dc2626', marginTop: -8, marginBottom: 16 }}>
          Fill in company name, a valid slug, and at least one tab before saving.
        </p>
      )}

      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: 13, color: '#64748b', fontWeight: 600 }}>Show generated tenant config file</summary>
        <pre style={{ background: '#0f172a', color: '#e2e8f0', padding: 16, borderRadius: 8, overflow: 'auto', fontSize: 12, lineHeight: 1.6, maxHeight: 420, marginTop: 8 }}>
          <code>{tenantFile}</code>
        </pre>
      </details>
    </section>
  )
}

// ─── Shared bits ──────────────────────────────────────────────────────────
const fieldStyle: React.CSSProperties = { width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 14, outline: 'none', marginBottom: 16, background: '#fff' }

function Field({ label, children, help, required }: { label: string; children: React.ReactNode; help?: string; required?: boolean }) {
  return (
    <label style={{ display: 'block', marginBottom: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b', marginBottom: 6 }}>{label} {required && <span style={{ color: '#dc2626' }}>*</span>}</div>
      {children}
      {help && <div style={{ fontSize: 11, color: '#64748b', marginTop: -10, marginBottom: 12 }}>{help}</div>}
    </label>
  )
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 44, height: 36, border: '1px solid #cbd5e1', borderRadius: 6, padding: 2, background: '#fff' }} />
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} style={{ flex: '0 0 110px', padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, outline: 'none', fontFamily: 'monospace', background: '#fff' }} />
      <span style={{ fontSize: 13, color: '#1e293b', fontWeight: 500 }}>{label}</span>
    </div>
  )
}
