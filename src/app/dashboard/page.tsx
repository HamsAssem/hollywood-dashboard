export const dynamic = 'force-dynamic'
export const revalidate = 0

import Dashboard from '@/components/dashboard/Dashboard'
import { TenantCssVars } from '@/context/TenantContext'
import { tenant } from '@/lib/tenant-config'

export default function DashboardPage() {
  return (
    <>
      <TenantCssVars tenant={tenant} />
      <Dashboard tenant={tenant} />
    </>
  )
}
