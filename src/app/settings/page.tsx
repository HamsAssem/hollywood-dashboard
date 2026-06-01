export const dynamic = 'force-dynamic'

import { TenantCssVars, TenantProvider } from '@/context/TenantContext'
import { tenant } from '@/lib/tenant-config'
import SettingsEditor from '@/components/settings/SettingsEditor'

export const metadata = {
  title: `Settings — ${tenant.name}`,
}

export default function SettingsPage() {
  return (
    <>
      <TenantCssVars tenant={tenant} />
      <TenantProvider tenant={tenant}>
        <SettingsEditor />
      </TenantProvider>
    </>
  )
}
