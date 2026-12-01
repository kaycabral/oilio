import { z } from 'zod'

import { NonNegativeInt } from '@/domain/value-objects'

export const BillingCycle = z.literal(['monthly', 'quarterly', 'semiannual', 'annual'])
export type BillingCycle = z.infer<typeof BillingCycle>

export const BILLING_CYCLES: readonly BillingCycle[] = [
  'monthly',
  'quarterly',
  'semiannual',
  'annual',
]

export const UsageLimit = z.union([
  z.object({ kind: z.literal('unlimited') }),
  z.object({ kind: z.literal('count'), quantity: z.number() }),
])
export type UsageLimit = z.infer<typeof UsageLimit>

export const AllowedTimeScope = z.object({
  daysOfWeek: z.array(z.number()).optional(),
  hourRange: z.object({ start: z.string(), end: z.string() }).optional(),
  advanceBookingDays: z.number().optional(),
})
export type AllowedTimeScope = z.infer<typeof AllowedTimeScope>

export const BookingLimits = z.object({
  maxPerDay: z.number().optional(),
  maxConcurrent: z.number().optional(),
  requireCompleteBeforeNext: z.boolean().optional(),
})
export type BookingLimits = z.infer<typeof BookingLimits>

export const SubscriptionPlan = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  priceCents: NonNegativeInt,
  billingCycle: BillingCycle,
  includedItemIds: z.array(z.string()),
  includedCategoryIds: z.array(z.string()),
  usageLimit: UsageLimit,
  unitAllowlist: z.array(z.string()).nullable().optional(),
  allowedTimeScope: AllowedTimeScope.nullable().optional(),
  bookingLimits: BookingLimits.nullable().optional(),
  active: z.boolean(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type SubscriptionPlan = z.infer<typeof SubscriptionPlan>
