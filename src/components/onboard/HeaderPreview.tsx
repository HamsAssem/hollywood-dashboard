'use client'

import type { WizardState } from './types'

/** Mini live preview of how the dashboard header will look with these settings. */
export default function HeaderPreview({ s }: { s: WizardState }) {
  const { brand, name, tagline, tabs } = s
  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
      {/* Header */}
      <div
        style={{
          background: brand.primary,
          padding: '14px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#f8fafc', fontWeight: 700, fontSize: 15 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: brand.accent, display: 'inline-block' }} />
            <span style={{ color: brand.accent }}>{name || 'Your company'}</span>
            {tagline ? <span style={{ color: '#94a3b8', fontWeight: 400 }}>— {tagline}</span> : null}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>
            {tabs.map((t) => t[0].toUpperCase() + t.slice(1)).join(' · ') || 'No tabs selected yet'}
          </div>
        </div>
        <div
          style={{
            fontFamily: brand.wordmarkFont,
            fontStyle: brand.wordmarkItalic ? 'italic' : 'normal',
            fontWeight: 700,
            fontSize: 18,
            color: brand.accent,
          }}
        >
          {name || 'Your Brand'}
        </div>
      </div>
      {/* Tab bar */}
      <div style={{ background: brand.primary, borderTop: `1px solid ${brand.primaryDeep}`, display: 'flex' }}>
        {tabs.length === 0 && (
          <div style={{ padding: '10px 16px', color: '#94a3b8', fontSize: 12 }}>(no tabs)</div>
        )}
        {tabs.map((t, i) => (
          <div
            key={t}
            style={{
              padding: '10px 16px',
              fontSize: 12,
              fontWeight: 500,
              color: i === 0 ? brand.accent : '#cbd5e1',
              borderBottom: i === 0 ? `2px solid ${brand.accent}` : '2px solid transparent',
              background: i === 0 ? brand.primaryDeep : 'transparent',
            }}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </div>
        ))}
      </div>
      {/* Body */}
      <div style={{ background: '#f8fafc', padding: 32, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
        Dashboard preview — {tabs[0] ?? 'no tab'} would render here.
      </div>
    </div>
  )
}
