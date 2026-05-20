'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useDate } from '@/context/DateContext'
import { useTenant } from '@/context/TenantContext'
import { COLORS } from '@/lib/constants'

const PRESETS = [
  { label: 'Today', days: 0 },
  { label: '7 Days', days: 7 },
  { label: '14 Days', days: 14 },
  { label: '30 Days', days: 30 },
]

function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().split('T')[0]
}

export default function Header() {
  const tenant = useTenant()
  const tz = tenant.locale.timezone
  const enabledTabsLabel = tenant.tabs.map((id) => id.charAt(0).toUpperCase() + id.slice(1)).join(' · ')
  const wordmark = tenant.brand.wordmark ?? tenant.name
  const wordmarkFont = tenant.brand.wordmarkFont ?? 'Georgia, "Times New Roman", serif'
  const wordmarkItalic = tenant.brand.wordmarkItalic !== false
  const chatbotEnabled = tenant.features?.chatbotToggle !== false
  const settingsHref = `/${tenant.slug}/settings`

  const {
    mode, setMode,
    selectedDate, setSelectedDate,
    startDate, setStartDate,
    endDate, setEndDate,
  } = useDate()

  const [chatbotOn, setChatbotOn] = useState(false)
  const [chatbotLoading, setChatbotLoading] = useState(true)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  useEffect(() => {
    if (!chatbotEnabled) { setChatbotLoading(false); return }
    fetch('/api/settings/chatbot-toggle')
      .then((r) => r.json())
      .then((d) => setChatbotOn(!!d.enabled))
      .catch(() => {})
      .finally(() => setChatbotLoading(false))
  }, [chatbotEnabled])

  const toggleChatbot = useCallback(async () => {
    const next = !chatbotOn
    setChatbotOn(next)
    try {
      await fetch('/api/settings/chatbot-toggle', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
    } catch { setChatbotOn(!next) }
  }, [chatbotOn])

  function getLocalToday(): string {
    const now = new Date()
    const local = new Date(now.toLocaleString('en-US', { timeZone: tz }))
    return local.getFullYear() + '-' + String(local.getMonth() + 1).padStart(2, '0') + '-' + String(local.getDate()).padStart(2, '0')
  }
  const today = getLocalToday()

  function handlePreset(days: number) {
    if (days === 0) { setMode('single'); setSelectedDate(today) }
    else { setMode('range'); setStartDate(daysAgo(days - 1)); setEndDate(today) }
  }

  const dateLabel = mode === 'single' ? selectedDate : `${startDate} → ${endDate}`
  const initials = tenant.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <header style={{ background: COLORS.primary, borderBottom: `1px solid ${COLORS.primaryDeep}` }} className="px-6 py-4">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-[20px] font-bold flex items-center gap-2" style={{ color: '#f8fafc' }}>
            <span className="inline-block w-2 h-2 rounded-full animate-pulse-dot" style={{ background: COLORS.accent }} />
            <span style={{ color: COLORS.accent }}>{tenant.name}</span>
            {tenant.tagline ? (
              <>
                <span style={{ color: '#475569', fontWeight: 400 }}>{'—'}</span>
                <span>{tenant.tagline}</span>
              </>
            ) : null}
          </h1>
          <p className="text-[12px] mt-1" style={{ color: '#94a3b8' }}>
            {dateLabel}{' · '}{enabledTabsLabel}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {chatbotEnabled && (
            <>
              <button
                onClick={toggleChatbot}
                disabled={chatbotLoading}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border"
                style={{
                  background: chatbotOn ? COLORS.accent : 'transparent',
                  color: chatbotOn ? COLORS.primary : '#cbd5e1',
                  borderColor: chatbotOn ? COLORS.accentSoft : '#334155',
                  opacity: chatbotLoading ? 0.5 : 1,
                }}
              >
                <span className="inline-block w-2 h-2 rounded-full" style={{ background: chatbotOn ? COLORS.primary : '#94a3b8' }} />
                {String.fromCodePoint(0x1F916)} Chatbot {chatbotOn ? 'ON' : 'OFF'}
              </button>
              <span className="w-px h-6" style={{ background: '#334155' }} />
            </>
          )}

          <div className="flex rounded-lg p-0.5 gap-0.5" style={{ background: COLORS.primaryDeep }}>
            {PRESETS.map((p) => {
              const isActive =
                (p.days === 0 && mode === 'single' && selectedDate === today) ||
                (p.days > 0 && mode === 'range' && startDate === daysAgo(p.days - 1) && endDate === today)
              return (
                <button
                  key={p.days}
                  onClick={() => handlePreset(p.days)}
                  className="px-3 py-1.5 text-[11px] font-medium rounded-md transition-all"
                  style={{
                    background: isActive ? COLORS.accent : 'transparent',
                    color: isActive ? COLORS.primary : '#cbd5e1',
                    boxShadow: isActive ? '0 1px 2px rgba(0,0,0,0.2)' : 'none',
                  }}
                >{p.label}</button>
              )
            })}
          </div>

          <div className="flex rounded-lg p-0.5" style={{ background: COLORS.primaryDeep }}>
            <button onClick={() => setMode('single')} className="px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-all" style={{ background: mode === 'single' ? '#fff' : 'transparent', color: mode === 'single' ? COLORS.text : '#94a3b8' }}>Day</button>
            <button onClick={() => setMode('range')} className="px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-all" style={{ background: mode === 'range' ? '#fff' : 'transparent', color: mode === 'range' ? COLORS.text : '#94a3b8' }}>Range</button>
          </div>

          {mode === 'single' ? (
            <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="text-xs rounded-lg px-2.5 py-1.5 focus:outline-none" style={{ background: '#fff', border: `1px solid ${COLORS.primaryDeep}`, color: COLORS.text }} />
          ) : (
            <div className="flex items-center gap-1.5">
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="text-xs rounded-lg px-2.5 py-1.5 focus:outline-none" style={{ background: '#fff', border: `1px solid ${COLORS.primaryDeep}`, color: COLORS.text }} />
              <span style={{ color: '#94a3b8' }} className="text-xs">{'→'}</span>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="text-xs rounded-lg px-2.5 py-1.5 focus:outline-none" style={{ background: '#fff', border: `1px solid ${COLORS.primaryDeep}`, color: COLORS.text }} />
            </div>
          )}

          <span className="w-px h-6" style={{ background: '#334155' }} />

          <span style={{ fontFamily: wordmarkFont, fontWeight: 700, fontSize: 22, color: COLORS.accent, letterSpacing: '0.5px', fontStyle: wordmarkItalic ? 'italic' : 'normal' }}>
            {wordmark}
          </span>

          {/* User / settings menu */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setUserMenuOpen((v) => !v)}
              aria-label="Account menu"
              style={{
                width: 36, height: 36, borderRadius: '50%',
                background: COLORS.accent, color: COLORS.primary,
                border: 'none', fontWeight: 700, fontSize: 13,
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              {initials}
            </button>
            {userMenuOpen && (
              <>
                <div
                  onClick={() => setUserMenuOpen(false)}
                  style={{ position: 'fixed', inset: 0, zIndex: 9 }}
                />
                <div
                  style={{
                    position: 'absolute', top: 44, right: 0, zIndex: 10,
                    background: '#fff', borderRadius: 10, boxShadow: '0 4px 24px rgba(0,0,0,0.25)',
                    minWidth: 240, overflow: 'hidden', border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ padding: '14px 16px', borderBottom: '1px solid #f1f5f9' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.text }}>{tenant.name}</div>
                    <div style={{ fontSize: 11, color: COLORS.muted, fontFamily: 'monospace', marginTop: 2 }}>/{tenant.slug}</div>
                  </div>
                  <MenuLink href={settingsHref} icon="⚙">Settings & connectors</MenuLink>
                  <MenuLink href={`/${tenant.slug}/dashboard`} icon="📊">View dashboard</MenuLink>
                  <MenuLink href="/" icon="🏠">Back to home</MenuLink>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

function MenuLink({ href, icon, children }: { href: string; icon: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 16px', fontSize: 13, color: '#1e293b',
        textDecoration: 'none',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.background = '#f8fafc' }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
    >
      <span style={{ fontSize: 14 }}>{icon}</span>
      <span>{children}</span>
    </Link>
  )
}
