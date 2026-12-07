import { z } from 'zod'

import { BillingCycle } from '@/domain/billing/tiers'
import { OrgBillingStatus } from '@/domain/types/org-billing'

export const PaidTier = z.literal(['pro', 'max'])
export type PaidTier = z.infer<typeof PaidTier>

export const StoredUnitBilling = z.object({
  orgId: z.string(),
  unitId: z.string(),
  tier: PaidTier,
  status: OrgBillingStatus,
  billingCycle: BillingCycle.nullable(),
  stripeSubscriptionId: z.string().nullable(),
  currentPeriodEnd: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  paymentDueSince: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type StoredUnitBilling = z.infer<typeof StoredUnitBilling>
