import { z } from 'zod'

import { NonEmptyString, NonNegativeInt } from '@/domain/value-objects'
import { MeasureUnit } from './measure-unit'
import { CommissionRule } from './member-operation'

export const ORDER_STATUSES = ['open', 'closed', 'cancelled'] as const
export const OrderStatus = z.literal(ORDER_STATUSES)
export type OrderStatus = z.infer<typeof OrderStatus>

export const PAYMENT_METHODS = ['cash', 'credit_card', 'debit_card', 'pix'] as const
export const PaymentMethod = z.literal(PAYMENT_METHODS)
export type PaymentMethod = z.infer<typeof PaymentMethod>

export const ORDER_ITEM_KINDS = ['service', 'product'] as const
export const OrderItemKind = z.literal(ORDER_ITEM_KINDS)
export type OrderItemKind = z.infer<typeof OrderItemKind>

export const ORDER_COVERAGES = ['sale', 'subscription'] as const
export const OrderCoverage = z.literal(ORDER_COVERAGES)
export type OrderCoverage = z.infer<typeof OrderCoverage>

export function coverageOf(item: { coverage?: OrderCoverage }): OrderCoverage {
  return item.coverage ?? 'sale'
}

export const OrderItem = z.object({
  id: NonEmptyString,
  kind: OrderItemKind,
  refId: NonEmptyString,
  name: NonEmptyString,
  quantity: z.number().positive(),
  measureUnit: MeasureUnit.optional(),
  unitPriceCents: NonNegativeInt,
  labelTotalCents: z.number().int().positive().optional(),
  totalCents: NonNegativeInt,
  startingPriceCents: NonNegativeInt.optional(),
  priceConfirmed: z.boolean().optional(),
  commission: CommissionRule.nullable(),
  commissionMinTotalCents: z.number().int().positive().optional(),
  attributedUserId: NonEmptyString,
  coverage: OrderCoverage.optional(),
  subscriptionId: z.string().nullable().optional(),
})
export type OrderItem = z.infer<typeof OrderItem>

const orderCommonFields = {
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  customerId: z.string().nullable(),
  appointmentId: z.string().nullable(),
  items: z.array(OrderItem),
  discountCents: NonNegativeInt,
  discountPercent: z.number().gt(0).max(100).nullable().optional(),
  number: z.number().int().positive().optional(),
  sentAt: z.string().nullable().optional(),
  subtotalCents: NonNegativeInt,
  totalCents: NonNegativeInt,
  createdAt: z.string(),
  updatedAt: z.string(),
}

export const OpenOrder = z.object({
  ...orderCommonFields,
  status: z.literal('open'),
  closedAt: z.null(),
  paymentMethod: z.null(),
})
export const ClosedOrder = z.object({
  ...orderCommonFields,
  status: z.literal('closed'),
  closedAt: z.string(),
  paymentMethod: PaymentMethod.nullable(),
})
export const CancelledOrder = z.object({
  ...orderCommonFields,
  status: z.literal('cancelled'),
  closedAt: z.null(),
  paymentMethod: z.null(),
})

export const Order = z.union([OpenOrder, ClosedOrder, CancelledOrder])
export type Order = z.infer<typeof Order>
export type OpenOrder = z.infer<typeof OpenOrder>
export type ClosedOrder = z.infer<typeof ClosedOrder>
export type CancelledOrder = z.infer<typeof CancelledOrder>
