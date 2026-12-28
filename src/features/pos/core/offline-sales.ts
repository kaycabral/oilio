import { PAYMENT_METHODS, type PaymentMethod } from '@/domain'
import { MAX_INVOICE_NOTE, SalePayment } from '@/features/orders/core/sale-payment'
import { z } from 'zod'

const OfflineSaleSchema = z.object({
  clientRef: z.string().min(8).max(64),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive(),
        displayedPriceCents: z.number().int().min(0),
        labelTotalCents: z.number().int().positive().optional(),
      }),
    )
    .min(1),
  paymentMethod: z.enum(PAYMENT_METHODS),
  payments: z.array(SalePayment).min(2).optional(),
  cashReceivedCents: z.number().int().min(0).nullable().optional(),
  invoiceNote: z.string().max(MAX_INVOICE_NOTE).nullable().optional(),
  customerId: z.string().min(1).max(64).optional(),
  buyerTaxId: z
    .string()
    .regex(/^(\d{11}|\d{14})$/)
    .optional(),
  soldAt: z.iso.datetime(),
  totalCents: z.number().int().min(0),
  rejection: z.string().nullable(),
  voided: z.boolean().default(false),
})

export type OfflineSale = z.infer<typeof OfflineSaleSchema>

export type OfflineSaleLine = OfflineSale['lines'][number]

export type SendOutcome =
  | { readonly kind: 'sent'; readonly voidDone: boolean }
  | { readonly kind: 'rejected'; readonly reason: string }
  | { readonly kind: 'unreachable' }

const QueueSchema = z.array(z.unknown())

export function offlineSalesKey(unitId: string): string {
  return `oilio:pos:offline-sales:${unitId}`
}

export function parseQueue(raw: string | null): OfflineSale[] {
  if (raw === null) return []
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return []
  }
  const list = QueueSchema.safeParse(json)
  if (!list.success) return []
  return list.data.flatMap((entry) => {
    const sale = OfflineSaleSchema.safeParse(entry)
    return sale.success ? [sale.data] : []
  })
}

export function serializeQueue(queue: readonly OfflineSale[]): string {
  return JSON.stringify(queue)
}

export function newOfflineSale(input: {
  clientRef: string
  lines: readonly OfflineSaleLine[]
  paymentMethod: PaymentMethod
  payments?: readonly SalePayment[]
  cashReceivedCents?: number | null
  invoiceNote?: string | null
  customerId?: string | null
  buyerTaxId?: string | null
  soldAt: Date
  totalCents: number
}): OfflineSale {
  return {
    clientRef: input.clientRef,
    lines: [...input.lines],
    paymentMethod: input.paymentMethod,
    ...(input.payments && input.payments.length > 1 ? { payments: [...input.payments] } : {}),
    cashReceivedCents: input.cashReceivedCents ?? null,
    invoiceNote: input.invoiceNote ?? null,
    ...(input.customerId ? { customerId: input.customerId } : {}),
    ...(input.buyerTaxId ? { buyerTaxId: input.buyerTaxId } : {}),
    soldAt: input.soldAt.toISOString(),
    totalCents: input.totalCents,
    rejection: null,
    voided: false,
  }
}

export function enqueue(queue: readonly OfflineSale[], sale: OfflineSale): OfflineSale[] {
  if (queue.some((entry) => entry.clientRef === sale.clientRef)) return [...queue]
  return [...queue, sale]
}

export function settle(
  queue: readonly OfflineSale[],
  clientRef: string,
  outcome: SendOutcome,
): OfflineSale[] {
  if (outcome.kind === 'sent') {
    return queue.filter(
      (sale) => sale.clientRef !== clientRef || (sale.voided && !outcome.voidDone),
    )
  }
  if (outcome.kind === 'unreachable') return [...queue]
  return queue.map((sale) =>
    sale.clientRef === clientRef ? { ...sale, rejection: outcome.reason } : sale,
  )
}

export function voidSale(queue: readonly OfflineSale[], clientRef: string): OfflineSale[] {
  return queue.map((sale) =>
    sale.clientRef === clientRef ? { ...sale, voided: true, rejection: null } : sale,
  )
}

export function toSend(queue: readonly OfflineSale[]): OfflineSale[] {
  return queue.filter((sale) => sale.rejection === null)
}

export function retry(queue: readonly OfflineSale[], clientRef: string): OfflineSale[] {
  return queue.map((sale) => (sale.clientRef === clientRef ? { ...sale, rejection: null } : sale))
}

export function discard(queue: readonly OfflineSale[], clientRef: string): OfflineSale[] {
  return queue.filter((sale) => sale.clientRef !== clientRef)
}

export function waiting(queue: readonly OfflineSale[]): OfflineSale[] {
  return queue.filter((sale) => sale.rejection === null && !sale.voided)
}

export function rejected(queue: readonly OfflineSale[]): OfflineSale[] {
  return queue.filter((sale) => sale.rejection !== null)
}

export function outcomeOf(
  result: { ok: true } | { ok: false; error: string; retry?: true },
  voidDone = false,
): SendOutcome {
  if (result.ok) return { kind: 'sent', voidDone }
  if (result.retry === true) return { kind: 'unreachable' }
  return { kind: 'rejected', reason: result.error }
}
