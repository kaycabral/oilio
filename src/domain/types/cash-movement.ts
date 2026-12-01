import { z } from 'zod'

import { NonEmptyString } from '@/domain/value-objects'
import { PaymentMethod } from './order'

export const CASH_MOVEMENT_KINDS = [
  'sale',
  'sale_reversal',
  'sangria',
  'suprimento',
  'despesa',
] as const
export const CashMovementKind = z.literal(CASH_MOVEMENT_KINDS)
export type CashMovementKind = z.infer<typeof CashMovementKind>

export const CashMovementDirection = z.literal(['in', 'out'])
export type CashMovementDirection = z.infer<typeof CashMovementDirection>

const cashMovementCommonFields = {
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  amountCents: z.number(),
  description: z.string().nullable(),
  recordedByUid: NonEmptyString,
  createdAt: z.string(),
}

const SaleMovement = z.object({
  ...cashMovementCommonFields,
  kind: z.literal('sale'),
  direction: z.literal('in'),
  orderId: z.string(),
  paymentMethod: PaymentMethod.nullable(),
  expenseCategoryId: z.null(),
})
const SaleReversalMovement = z.object({
  ...cashMovementCommonFields,
  kind: z.literal('sale_reversal'),
  direction: z.literal('out'),
  orderId: z.string(),
  paymentMethod: PaymentMethod.nullable(),
  expenseCategoryId: z.null(),
})
const DespesaMovement = z.object({
  ...cashMovementCommonFields,
  kind: z.literal('despesa'),
  direction: z.literal('out'),
  orderId: z.null(),
  paymentMethod: z.null(),
  expenseCategoryId: z.string().nullable(),
})
const SangriaMovement = z.object({
  ...cashMovementCommonFields,
  kind: z.literal('sangria'),
  direction: z.literal('out'),
  orderId: z.null(),
  paymentMethod: z.null(),
  expenseCategoryId: z.null(),
})
const SuprimentoMovement = z.object({
  ...cashMovementCommonFields,
  kind: z.literal('suprimento'),
  direction: z.literal('in'),
  orderId: z.null(),
  paymentMethod: z.null(),
  expenseCategoryId: z.null(),
})

export const CashMovement = z.union([
  SaleMovement,
  SaleReversalMovement,
  DespesaMovement,
  SangriaMovement,
  SuprimentoMovement,
])
export type CashMovement = z.infer<typeof CashMovement>
export type SaleMovement = z.infer<typeof SaleMovement>
