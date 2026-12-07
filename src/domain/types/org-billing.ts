import { z } from 'zod'

import { BillingCycle, Tier } from '@/domain/billing/tiers'
import { NonNegativeInt } from '@/domain/value-objects'

export const ORG_BILLING_STATUSES = [
  'active',
  'trialing',
  'past_due',
  'canceled',
  'incomplete',
] as const
export const OrgBillingStatus = z.literal(ORG_BILLING_STATUSES)
export type OrgBillingStatus = z.infer<typeof OrgBillingStatus>

export const StoredOrgBilling = z.object({
  id: z.string(),
  orgId: z.string(),
  tier: Tier,
  status: OrgBillingStatus,
  billingCycle: BillingCycle.nullable(),
  unitQuantity: NonNegativeInt,
  stripeCustomerId: z.string().nullable(),
  stripeSubscriptionId: z.string().nullable(),
  currentPeriodEnd: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  paymentDueSince: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type StoredOrgBilling = z.infer<typeof StoredOrgBilling>
