import { z } from 'zod'

import { NonNegativeInt } from '@/domain/value-objects'

export const CHARGE_STATUSES = [
  'scheduled',
  'paid',
  'failed',
  'recovering',
  'refunded',
  'cancelled',
] as const
export const ChargeStatus = z.literal(CHARGE_STATUSES)
export type ChargeStatus = z.infer<typeof ChargeStatus>

export const ChargeFields = z.object({
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  subscriptionId: z.string(),
  customerId: z.string(),
  amountCents: NonNegativeInt,
  periodStartAt: z.string(),
  periodEndAt: z.string(),
  dueDate: z.string(),
  status: ChargeStatus,
  attempts: NonNegativeInt,
  paidAt: z.string().nullable(),
  failedAt: z.string().nullable(),
  failureReason: z.string().nullable(),
  refundedAt: z.string().nullable(),
  lastActorUid: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const Charge = ChargeFields.refine((c) => (c.status === 'paid' ? c.paidAt !== null : true), {
  message: 'charge paid requires paidAt',
}).refine((c) => (c.status === 'refunded' ? c.refundedAt !== null : true), {
  message: 'charge refunded requires refundedAt',
})
export type Charge = z.infer<typeof Charge>
