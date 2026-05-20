import { notFound } from 'next/navigation'
import Dashboard from '@/components/dashboard/Dashboard'
import { TenantCssVars } from '@/context/TenantContext'
import { resolveTenant } from '@/lib/tenants'

export const dynamic = 'force-dynamic'
export const revalidate = 0

interface PageProps {
  params: Promise<{ slug: string }>
}

/**
 * Per-tenant dashboard route. The slug in the URL drives which tenant config
 * gets loaded — colors, name, tabs, connectors all flip to match.
 *
 * Examples:
 *   /hollywood-clinics/dashboard
 *   /smile-dental/dashboard
 */
export default async function TenantDashboardPage({ params }: PageProps) {
  const { slug } = await params
  const tenant = await resolveTenant(slug)
  if (!tenant) notFound()

  return (
    <>
      <TenantCssVars tenant={tenant} />
      <Dashboard tenant={tenant} />
    </>
  )
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params
  const tenant = await resolveTenant(slug)
  if (!tenant) return { title: 'Not found' }
  return {
    title: tenant.tagline ? `${tenant.name} — ${tenant.tagline}` : tenant.name,
    description: `Real-time ${tenant.tabs.join(', ')} dashboard for ${tenant.name}`,
  }
}
