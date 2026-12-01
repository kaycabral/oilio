import { z } from 'zod'

import { NonEmptyString, NonNegativeInt } from '@/domain/value-objects'
import { OrderItemKind } from './order'

export const LIQUIDATION_STATUSES = ['pendente', 'pago'] as const
export const LiquidationStatus = z.literal(LIQUIDATION_STATUSES)
export type LiquidationStatus = z.infer<typeof LiquidationStatus>

export function liquidationStatusOf(c: { liquidationStatus?: string }): LiquidationStatus {
  return c.liquidationStatus === 'pago' ? 'pago' : 'pendente'
}

export const CommissionFields = z.object({
  id: z.string(),
  orgId: z.string(),
  orderId: z.string(),
  orderItemId: NonEmptyString,
  attributedUserId: NonEmptyString,
  attributedMemberName: z.string(),
  itemKind: OrderItemKind,
  itemName: NonEmptyString,
  itemTotalCents: NonNegativeInt,
  commissionKind: z.literal(['percentage', 'fixed']),
  commissionValue: z.number(),
  amountCents: NonNegativeInt,
  liquidationStatus: LiquidationStatus.optional(),
  paidAt: z.string().nullable().optional(),
  paymentProof: z.string().nullable().optional(),
  createdAt: z.string(),
})

export const Commission = CommissionFields.refine(
  (c) => (liquidationStatusOf(c) === 'pago' ? c.paidAt != null : c.paidAt == null),
  {
    message: 'paidAt deve existir sse a comissão está paga',
  },
)
export type Commission = z.infer<typeof Commission>
