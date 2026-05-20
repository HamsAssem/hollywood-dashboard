'use client'

import { ALL_TABS, COLORS } from '@/lib/constants'
import { useTenant } from '@/context/TenantContext'

interface TabBarProps {
  activeTab: string
  onTabChange: (tab: string) => void
}

export default function TabBar({ activeTab, onTabChange }: TabBarProps) {
  const tenant = useTenant()
  const tabs = ALL_TABS.filter((t) => tenant.tabs.includes(t.id))

  return (
    <nav
      className="overflow-x-auto scrollbar-hide"
      style={{ background: COLORS.primary, borderBottom: `1px solid ${COLORS.primaryDeep}` }}
    >
      <div className="flex">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className="px-5 py-3 text-[13px] font-medium cursor-pointer whitespace-nowrap transition-colors"
              style={{
                color: isActive ? COLORS.accent : '#cbd5e1',
                borderBottom: isActive ? `2px solid ${COLORS.accent}` : '2px solid transparent',
                background: isActive ? COLORS.primaryDeep : 'transparent',
              }}
              onMouseEnter={(e) => {
                if (!isActive) e.currentTarget.style.color = COLORS.accentSoft
              }}
              onMouseLeave={(e) => {
                if (!isActive) e.currentTarget.style.color = '#cbd5e1'
              }}
            >
              {tab.icon} {tab.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
