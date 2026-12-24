import { orgOffersPlans } from '@/domain'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import { notFound } from 'next/navigation'
import 'server-only'

export async function requireOrgOffersPlans(orgId: string): Promise<void> {
  if (!orgOffersPlans(await listUnitsForOrg(orgId))) notFound()
}
