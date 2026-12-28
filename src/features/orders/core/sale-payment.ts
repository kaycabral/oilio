import { PAYMENT_METHODS, PaymentMethod } from '@/domain'
import { maskBRLInput, parseBRLInput } from '@cbrl/br/money'
import { z } from 'zod'

export const MAX_SALE_PAYMENTS = 10
export const MAX_INVOICE_NOTE = 500

export const SalePayment = z.object({
  method: PaymentMethod,
  amountCents: z.number().int().positive(),
})
export type SalePayment = z.infer<typeof SalePayment>

const SalePayments = z.array(SalePayment).min(1).max(MAX_SALE_PAYMENTS)

/** @remarks Reads the hidden `payments` form field (JSON); null when absent or malformed. */
export function parsePaymentsField(raw: string): SalePayment[] | null {
  if (raw.trim() === '') return null
  try {
    const parsed = SalePayments.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function paidCents(payments: readonly SalePayment[]): number {
  return payments.reduce((sum, payment) => sum + payment.amountCents, 0)
}

export function cashPartCents(payments: readonly SalePayment[]): number {
  return payments
    .filter((payment) => payment.method === 'cash')
    .reduce((sum, payment) => sum + payment.amountCents, 0)
}

/** @remarks What is still missing (positive) or paid over (negative) against the total. */
export function remainingCents(totalCents: number, payments: readonly SalePayment[]): number {
  return totalCents - paidCents(payments)
}

/** @remarks Change owed on the cash part; null when there is no cash part or the amount received does not cover it. */
export function splitChangeCents(
  payments: readonly SalePayment[],
  receivedCents: number | null,
): number | null {
  const cash = cashPartCents(payments)
  if (cash === 0 || receivedCents === null || receivedCents < cash) return null
  return receivedCents - cash
}

export type PaymentProblem =
  'empty' | 'short' | 'over' | 'cash_received_without_cash' | 'cash_received_short'

export const PAYMENT_PROBLEM_MESSAGE: Record<PaymentProblem, string> = {
  empty: 'Informe a forma de pagamento',
  short: 'A soma dos pagamentos é menor que o total',
  over: 'A soma dos pagamentos passa do total',
  cash_received_without_cash: 'Valor recebido só vale para pagamento em dinheiro',
  cash_received_short: 'O valor recebido não cobre a parte em dinheiro',
}

/** @remarks Payments must add up exactly to the total; the cash received, when given, must cover the cash part. */
export function paymentProblem(
  totalCents: number,
  payments: readonly SalePayment[],
  receivedCents: number | null,
): PaymentProblem | null {
  if (payments.length === 0) return totalCents === 0 ? null : 'empty'
  const remaining = remainingCents(totalCents, payments)
  if (remaining > 0) return 'short'
  if (remaining < 0) return 'over'
  if (receivedCents === null) return null
  const cash = cashPartCents(payments)
  if (cash === 0) return 'cash_received_without_cash'
  return receivedCents < cash ? 'cash_received_short' : null
}

/** @remarks Trims the sale note; blank means no note. */
export function normalizeInvoiceNote(raw: string): string | null {
  const note = raw.trim().replace(/\s+/g, ' ')
  if (note === '') return null
  return note.slice(0, MAX_INVOICE_NOTE)
}

/**
 * @remarks Fits a split to the total the server charged. The checkout re-reads
 * prices and the lower one wins, so the total can only drop: the difference
 * comes off the last payments first. Null when the total went up.
 */
export function fitPayments(
  payments: readonly SalePayment[],
  totalCents: number,
): SalePayment[] | null {
  let excess = paidCents(payments) - totalCents
  if (excess < 0) return null
  const fitted: SalePayment[] = []
  for (const payment of [...payments].reverse()) {
    const cut = Math.min(excess, payment.amountCents)
    excess -= cut
    if (payment.amountCents - cut > 0) {
      fitted.unshift({ method: payment.method, amountCents: payment.amountCents - cut })
    }
  }
  return fitted
}

export interface PaymentRow {
  readonly method: PaymentMethod
  readonly amount: string
}

/** @remarks The rows typed on screen as payments, merging repeated methods and dropping empty amounts. */
export function rowsToPayments(rows: readonly PaymentRow[]): SalePayment[] {
  const byMethod = new Map<PaymentMethod, number>()
  for (const row of rows) {
    const cents = parseBRLInput(row.amount) ?? 0
    if (cents > 0) byMethod.set(row.method, (byMethod.get(row.method) ?? 0) + cents)
  }
  return [...byMethod].map(([method, amountCents]) => ({ method, amountCents }))
}

/** @remarks A new row: the first method not used yet, holding what is still missing. */
export function nextPaymentRow(totalCents: number, rows: readonly PaymentRow[]): PaymentRow {
  const used = new Set(rows.map((row) => row.method))
  const method = PAYMENT_METHODS.find((m) => !used.has(m)) ?? 'cash'
  const missing = Math.max(0, remainingCents(totalCents, rowsToPayments(rows)))
  return { method, amount: missing > 0 ? maskBRLInput(String(missing)) : '' }
}

export type ClosePaymentFields =
  | {
      readonly ok: true
      readonly payments: SalePayment[] | null
      readonly method: PaymentMethod | null
      readonly cashReceivedCents: number | null
      readonly invoiceNote: string | null
      readonly expectedTotalCents: number | null
    }
  | { readonly ok: false; readonly error: string }

/** @remarks Whole cents from a hidden field: null when empty, undefined when it is not an amount. */
function centsField(raw: string): number | null | undefined {
  if (raw.trim() === '') return null
  const cents = Number(raw)
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : undefined
}

/** @remarks Reads the close form: an optional split (JSON), the single method, the cash received (cents), the note and the total shown on screen. */
export function parseClosePaymentFields(field: (key: string) => string): ClosePaymentFields {
  const rawPayments = field('payments')
  const payments = parsePaymentsField(rawPayments)
  if (rawPayments.trim() !== '' && payments === null) {
    return { ok: false, error: 'Forma de pagamento inválida' }
  }
  const cashReceivedCents = centsField(field('cashReceivedCents'))
  if (cashReceivedCents === undefined) return { ok: false, error: 'Valor recebido inválido' }
  const expectedTotalCents = centsField(field('expectedTotalCents'))
  if (expectedTotalCents === undefined) return { ok: false, error: 'Total da venda inválido' }
  const single = PAYMENT_METHODS.find((m) => m === field('paymentMethod')) ?? null
  return {
    ok: true,
    payments,
    method: payments?.[0]?.method ?? single,
    cashReceivedCents,
    invoiceNote: normalizeInvoiceNote(field('invoiceNote')),
    expectedTotalCents,
  }
}

/** @remarks Change owed for a cash payment; null while the amount received does not cover the total. */
export function changeDueCents(totalCents: number, receivedCents: number | null): number | null {
  if (receivedCents === null || receivedCents < totalCents) return null
  return receivedCents - totalCents
}

const ROUND_TO_CENTS = [500, 1000] as const
const NOTES_CENTS = [2000, 5000, 10000, 20000] as const

/** @remarks Quick-pick amounts for cash: the exact total, then the next round values a customer usually hands over. */
export function cashSuggestionsCents(totalCents: number, max = 4): number[] {
  if (totalCents <= 0) return []
  const rounded = ROUND_TO_CENTS.map((step) => Math.ceil(totalCents / step) * step)
  const notes = NOTES_CENTS.filter((note) => note > totalCents)
  const above = [...rounded, ...notes].filter((value) => value > totalCents)
  return [...new Set([totalCents, ...above])].sort((a, b) => a - b).slice(0, max)
}
