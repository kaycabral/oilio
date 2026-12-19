import type { PaymentMethod } from '@/domain'
import {
  normalizeInvoiceNote,
  paymentProblem,
  rowsToPayments,
  splitChangeCents,
  type PaymentRow,
  type SalePayment,
} from '@/features/orders/core/sale-payment'
import { parseBRLInput } from '@cbrl/br/money'

export interface CheckoutInput {
  readonly totalCents: number
  readonly method: PaymentMethod | null
  readonly split: readonly PaymentRow[] | null
  readonly received: string
  readonly note: string
}

export interface CheckoutPayment {
  readonly method: PaymentMethod
  readonly payments: readonly SalePayment[] | undefined
  readonly cashReceivedCents: number | null
  readonly invoiceNote: string | null
}

function receivedCents(raw: string): number | null {
  return raw.trim() === '' ? null : parseBRLInput(raw)
}

/**
 * @remarks What the checkout sends when the sale is finished: one method, or a
 * split of two or more; the cash handed over only when part of it is cash.
 * Null while the payment is not ready (no method, cash short, split off the total).
 */
export function checkoutPayment(input: CheckoutInput): CheckoutPayment | null {
  const received = receivedCents(input.received)
  const invoiceNote = normalizeInvoiceNote(input.note)
  if (input.split === null) {
    if (input.method === null) return null
    const cash = input.method === 'cash'
    if (cash && received !== null && received < input.totalCents) return null
    return {
      method: input.method,
      payments: undefined,
      cashReceivedCents: cash ? received : null,
      invoiceNote,
    }
  }
  const payments = rowsToPayments(input.split)
  const first = payments[0]
  if (!first || paymentProblem(input.totalCents, payments, received) !== null) return null
  return {
    method: first.method,
    payments: payments.length > 1 ? payments : undefined,
    cashReceivedCents: payments.some((p) => p.method === 'cash') ? received : null,
    invoiceNote,
  }
}

/** @remarks Change to hand back for a finished sale, against the total the server charged. */
export function checkoutChangeCents(payment: CheckoutPayment, totalCents: number): number {
  if (payment.cashReceivedCents === null) return 0
  if (payment.payments !== undefined) {
    return splitChangeCents(payment.payments, payment.cashReceivedCents) ?? 0
  }
  return Math.max(0, payment.cashReceivedCents - totalCents)
}
