import { z } from 'zod'

import { NonEmptyString, NonNegativeInt } from '@/domain/value-objects'
import { AllowedTimeScope, BillingCycle, BookingLimits, UsageLimit } from './subscription-plan'

export const SUBSCRIPTION_STATUSES = [
  'active',
  'past_due',
  'cancelled',
  'cancelled_for_non_payment',
] as const
export const SubscriptionStatus = z.literal(SUBSCRIPTION_STATUSES)
export type SubscriptionStatus = z.infer<typeof SubscriptionStatus>

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  active: 'Ativa',
  past_due: 'Em recuperação',
  cancelled: 'Cancelada',
  cancelled_for_non_payment: 'Cancelada por inadimplência',
}

export const SubscriptionPlanSnapshot = z.object({
  planId: NonEmptyString,
  name: NonEmptyString,
  priceCents: NonNegativeInt,
  billingCycle: BillingCycle,
  includedItemIds: z.array(z.string()),
  includedCategoryIds: z.array(z.string()),
  usageLimit: UsageLimit,
  unitAllowlist: z.array(z.string()).optional(),
  allowedTimeScope: AllowedTimeScope.optional(),
  bookingLimits: BookingLimits.optional(),
})
export type SubscriptionPlanSnapshot = z.infer<typeof SubscriptionPlanSnapshot>

export const SubscriptionPeriod = z.object({
  startAt: z.string(),
  endAt: z.string(),
  consumed: z.number(),
})
export type SubscriptionPeriod = z.infer<typeof SubscriptionPeriod>

export const Subscription = z
  .object({
    id: z.string(),
    orgId: z.string(),
    unitId: z.string(),
    customerId: z.string(),
    customerUserId: NonEmptyString.nullable(),
    plan: SubscriptionPlanSnapshot,
    status: SubscriptionStatus,
    currentPeriod: SubscriptionPeriod,
    cancelAtPeriodEnd: z.boolean(),
    nextChargeDate: z.string().nullable(),
    pastDueCycles: NonNegativeInt,
    pastDueThreshold: NonNegativeInt,
    cancellationReason: z.string().nullable(),
    cancelledAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })

  .refine(
    (s) => {
      const cancelled = s.status === 'cancelled' || s.status === 'cancelled_for_non_payment'
      return cancelled ? s.cancelledAt !== null : s.cancelledAt === null
    },
    { message: 'cancelledAt deve existir sse status é cancelado' },
  )
export type Subscription = z.infer<typeof Subscription>
