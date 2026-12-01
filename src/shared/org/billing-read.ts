import type { Tier } from '@/domain/billing/tiers'
import type { StoredOrgBilling } from '@/domain/types/org-billing'
import { sessionDb } from '@/shared/db/client'
import { orgBillingFromRow } from '@/shared/db/mappers/org-billing'
import { must } from '@/shared/db/query'
import 'server-only'

export function freeOrgBilling(orgId: string): StoredOrgBilling {
  return {
    id: orgId,
    orgId,
    tier: 'free',
    status: 'active',
    billingCycle: null,
    unitQuantity: 1,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    createdAt: '',
    updatedAt: '',
  }
}

export function isBillingEnabled(): boolean {
  return process.env.BILLING_ENABLED !== 'false'
}

export function complimentaryOrgBilling(orgId: string): StoredOrgBilling {
  return { ...freeOrgBilling(orgId), tier: 'advanced' }
}

export async function getOrgBilling(orgId: string): Promise<StoredOrgBilling> {
  if (!isBillingEnabled()) return complimentaryOrgBilling(orgId)
  const db = await sessionDb()
  const row = must(await db.from('org_billing').select('*').eq('org_id', orgId).maybeSingle())
  return row ? orgBillingFromRow(row) : freeOrgBilling(orgId)
}

export async function getOrgTier(orgId: string): Promise<Tier> {
  return (await getOrgBilling(orgId)).tier
}
