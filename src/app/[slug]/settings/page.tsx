import { notFound } from 'next/navigation'
import { resolveTenant } from '@/lib/tenants'
import { TenantCssVars, TenantProvider } from '@/context/TenantContext'
import SettingsEditor from '@/components/settings/SettingsEditor'

export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ slug: string }>
}

export default async function SettingsPage({ params }: PageProps) {
  const { slug } = await params
  const tenant = await resolveTenant(slug)
  if (!tenant) notFound()

  return (
    <>
      <TenantCssVars tenant={tenant} />
      <TenantProvider tenant={tenant}>
        <SettingsEditor />
      </TenantProvider>
    </>
  )
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params
  const tenant = await resolveTenant(slug)
  if (!tenant) return { title: 'Settings' }
  return { title: `Settings — ${tenant.name}` }
}
