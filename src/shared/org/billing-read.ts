import { type BillingStanding, billingStanding, effectiveTier } from '@/domain/billing/standing'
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
    paymentDueSince: null,
    createdAt: '',
    updatedAt: '',
  }
}

/** @remarks The stored billing row as Stripe left it (tier as paid for, not as features follow). */
export async function getOrgBilling(orgId: string): Promise<StoredOrgBilling> {
  const db = await sessionDb()
  const row = must(await db.from('org_billing').select('*').eq('org_id', orgId).maybeSingle())
  return row ? orgBillingFromRow(row) : freeOrgBilling(orgId)
}

export async function getOrgBillingStanding(orgId: string): Promise<BillingStanding> {
  return billingStanding((await getOrgBilling(orgId)).paymentDueSince, new Date())
}

/** @remarks The tier every feature gate follows: the paid tier pauses to Free after the grace period. */
export async function getOrgTier(orgId: string): Promise<Tier> {
  const billing = await getOrgBilling(orgId)
  return effectiveTier(billing.tier, billingStanding(billing.paymentDueSince, new Date()))
}
