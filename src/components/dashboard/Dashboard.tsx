'use client'

import { useState } from 'react'
import { DateProvider } from '@/context/DateContext'
import { TenantProvider } from '@/context/TenantContext'
import Header from '@/components/dashboard/Header'
import TabBar from '@/components/dashboard/TabBar'
import PreviewBanner from '@/components/dashboard/PreviewBanner'
import ErrorBoundary from '@/components/ui/ErrorBoundary'
import InboxTab from '@/components/tabs/InboxTab'
import AppointmentsTab from '@/components/tabs/AppointmentsTab'
import CampaignsTab from '@/components/tabs/CampaignsTab'
import type { TenantConfig } from '@/lib/tenant-config'

interface DashboardProps {
  /** Tenant config for this view. Defaults to the singleton if omitted. */
  tenant: TenantConfig
}

export default function Dashboard({ tenant }: DashboardProps) {
  // Default active tab = first enabled, falling back to 'inbox'
  const firstTab = tenant.tabs[0] ?? 'inbox'
  const [activeTab, setActiveTab] = useState<string>(firstTab)

  return (
    <TenantProvider tenant={tenant}>
      <DateProvider>
        <Header />
        <PreviewBanner />
        <TabBar activeTab={activeTab} onTabChange={setActiveTab} />
        <main className="p-6">
          <ErrorBoundary key={activeTab}>
            {activeTab === 'campaigns' && <CampaignsTab />}
            {activeTab === 'inbox' && <InboxTab />}
            {activeTab === 'appointments' && <AppointmentsTab />}
          </ErrorBoundary>
        </main>
      </DateProvider>
    </TenantProvider>
  )
}
