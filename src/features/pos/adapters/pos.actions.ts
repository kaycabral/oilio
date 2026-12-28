'use server'

import { MAX_ITEM_QUANTITY, PAYMENT_METHODS, type PaymentMethod } from '@/domain'
import { issueNfce } from '@/features/fiscal/adapters/nfce.actions'
import { closeOrder } from '@/features/orders/adapters/close.actions'
import { cancelOpenOrder } from '@/features/orders/adapters/order-write-helpers'
import { saveOrder } from '@/features/orders/adapters/save-order.actions'
import {
  fitPayments,
  MAX_INVOICE_NOTE,
  MAX_SALE_PAYMENTS,
  SalePayment,
} from '@/features/orders/core/sale-payment'
import {
  invoiceOutcome,
  saleInvoice,
  type PosInvoiceOutcome,
} from '@/features/pos/core/sale-invoice'
import { sessionDb } from '@/shared/db/client'
import { FISCAL_DOCUMENT_COLUMNS, fiscalDocumentFromRow } from '@/shared/db/mappers/fiscal'
import { requireCan } from '@/shared/org/membership'
import { formatBRLFromCents } from '@cbrl/br/money'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

const MAX_LINES = 500

const PosSaleInput = z.object({
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive().max(MAX_ITEM_QUANTITY),
        displayedPriceCents: z.number().int().min(0),
        labelTotalCents: z.number().int().positive().optional(),
      }),
    )
    .min(1)
    .max(MAX_LINES),
  paymentMethod: z.enum(PAYMENT_METHODS),
  payments: z.array(SalePayment).min(2).max(MAX_SALE_PAYMENTS).optional(),
  cashReceivedCents: z.number().int().min(0).nullable().optional(),
  invoiceNote: z.string().max(MAX_INVOICE_NOTE).nullable().optional(),
  customerId: z.string().min(1).max(64).optional(),
  clientRef: z.string().min(8).max(64).optional(),
  soldOfflineAt: z.iso.datetime().optional(),
  totalCents: z.number().int().min(0).optional(),
})

export type PosSaleInput = z.infer<typeof PosSaleInput>

export type PosSaleResult =
  | {
      readonly ok: true
      readonly orderId: string
      readonly totalCents: number
      readonly paymentMethod: PaymentMethod
    }
  | {
      readonly ok: false
      readonly error: string
      readonly retry?: true
      readonly totalChanged?: true
    }

export type PosVoidResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string; readonly retry?: true }

const UNIQUE_VIOLATION = '23505'
const SALE_IN_FLIGHT = 'Venda ainda sendo enviada'

type KnownSale = {
  id: string
  status: string
  total_cents: number
  payment_method: string | null
  created_at: string
}

const STALLED_AFTER_MS = 2 * 60_000

async function saleByClientRef(orgId: string, clientRef: string): Promise<KnownSale | null> {
  const db = await sessionDb()
  const { data } = await db
    .from('orders')
    .select('id, status, total_cents, payment_method, created_at')
    .eq('org_id', orgId)
    .eq('client_ref', clientRef)
    .neq('status', 'cancelled')
    .maybeSingle()
  return data
}

/** @remarks An attempt that opened the sale but never closed it (the server stopped half-way) is cancelled, so the device's next send records it again instead of waiting forever. */
function isStalled(sale: KnownSale): boolean {
  return sale.status === 'open' && Date.now() - Date.parse(sale.created_at) > STALLED_AFTER_MS
}

function alreadyRecorded(sale: KnownSale, fallback: PaymentMethod): PosSaleResult {
  if (sale.status !== 'closed') return { ok: false, error: SALE_IN_FLIGHT, retry: true }
  const method = PAYMENT_METHODS.find((m) => m === sale.payment_method) ?? fallback
  return { ok: true, orderId: sale.id, totalCents: sale.total_cents, paymentMethod: method }
}

async function earlierAttempt(
  orgId: string,
  clientRef: string | undefined,
  paymentMethod: PaymentMethod,
): Promise<PosSaleResult | null> {
  const known = clientRef === undefined ? null : await saleByClientRef(orgId, clientRef)
  if (known === null) return null
  if (!isStalled(known)) return alreadyRecorded(known, paymentMethod)
  await cancelOpenOrder(orgId, known.id)
  return null
}

async function claimClientRef(
  orgId: string,
  orderId: string,
  clientRef: string,
  soldOfflineAt: string | undefined,
): Promise<'claimed' | 'taken' | 'failed'> {
  const db = await sessionDb()
  const { error } = await db
    .from('orders')
    .update({ client_ref: clientRef, offline_sold_at: soldOfflineAt ?? null })
    .eq('org_id', orgId)
    .eq('id', orderId)
  if (error === null) return 'claimed'
  return error.code === UNIQUE_VIOLATION ? 'taken' : 'failed'
}

async function savedTotalCents(orgId: string, orderId: string): Promise<number | null> {
  const db = await sessionDb()
  const { data } = await db
    .from('orders')
    .select('total_cents')
    .eq('org_id', orgId)
    .eq('id', orderId)
    .maybeSingle()
  return data?.total_cents ?? null
}

async function tagSale(
  orgId: string,
  orderId: string,
  sale: { clientRef: string; soldOfflineAt: string | undefined; paymentMethod: PaymentMethod },
): Promise<PosSaleResult | null> {
  const { clientRef, soldOfflineAt, paymentMethod } = sale
  const claim = await claimClientRef(orgId, orderId, clientRef, soldOfflineAt)
  if (claim === 'claimed') return null
  await cancelOpenOrder(orgId, orderId)
  const known = claim === 'taken' ? await saleByClientRef(orgId, clientRef) : null
  if (known) return alreadyRecorded(known, paymentMethod)
  return { ok: false, error: SALE_IN_FLIGHT, retry: true }
}

/** @remarks The total the cashier saw and collected. A sale made offline was already paid, so it is recorded as it happened and has nothing left to confirm. */
function expectedTotalCents(
  sale: Pick<PosSaleInput, 'totalCents' | 'soldOfflineAt'>,
): number | null {
  return sale.soldOfflineAt === undefined ? (sale.totalCents ?? null) : null
}

/** @remarks Cancels the sale and sends it back to the cashier when the server's total is not the one collected; null when they agree. */
async function totalChange(
  orgId: string,
  orderId: string,
  sale: Pick<PosSaleInput, 'totalCents' | 'soldOfflineAt'>,
): Promise<PosSaleResult | null> {
  const expected = expectedTotalCents(sale)
  if (expected === null) return null
  const charged = await savedTotalCents(orgId, orderId)
  if (charged === null || charged === expected) return null
  await cancelOpenOrder(orgId, orderId)
  return {
    ok: false,
    error: `O total mudou de ${formatBRLFromCents(expected)} para ${formatBRLFromCents(charged)}. Confira e cobre o novo valor.`,
    totalChanged: true,
  }
}

/** @remarks The close form of a checkout sale; a split is fitted to the total the server charged, null when it no longer fits. */
async function closeForm(
  orgId: string,
  orderId: string,
  sale: Pick<
    PosSaleInput,
    | 'paymentMethod'
    | 'payments'
    | 'cashReceivedCents'
    | 'invoiceNote'
    | 'totalCents'
    | 'soldOfflineAt'
  >,
): Promise<FormData | null> {
  const form = new FormData()
  form.set('paymentMethod', sale.paymentMethod)
  let cashPart = sale.paymentMethod === 'cash'
  if (sale.payments !== undefined) {
    const fitted = fitPayments(sale.payments, (await savedTotalCents(orgId, orderId)) ?? 0)
    if (fitted === null) return null
    if (fitted.length > 0) form.set('payments', JSON.stringify(fitted))
    cashPart = fitted.some((payment) => payment.method === 'cash')
  }
  if (cashPart && typeof sale.cashReceivedCents === 'number') {
    form.set('cashReceivedCents', String(sale.cashReceivedCents))
  }
  if (sale.invoiceNote) form.set('invoiceNote', sale.invoiceNote)
  const expected = expectedTotalCents(sale)
  if (expected !== null) form.set('expectedTotalCents', String(expected))
  return form
}

/**
 * @remarks One checkout sale = one order opened and closed in the same call,
 * attributed to the signed-in cashier (no service in the sale, so the
 * products go to whoever sells them) and, when one is picked or found by the
 * CPF on the note, linked to the customer. Prices are re-read from the catalog
 * (the lower of shown and current wins), and a total other than the one shown
 * is sent back to the cashier instead of charged; stock and the cash entry follow
 * `close_order`. A sale that fails to close is cancelled, so no open order is
 * left behind. A sale sent with a `clientRef` (made on the device, possibly
 * offline) is recorded once: sending it again returns the sale already
 * recorded.
 */
export async function completePosSale(raw: PosSaleInput): Promise<PosSaleResult> {
  const parsed = PosSaleInput.safeParse(raw)
  if (!parsed.success) return { ok: false, error: 'Venda inválida' }
  const access = await requireCan('canCharge')
  if (!access.ok) return { ok: false, error: access.error }

  const { lines, paymentMethod, clientRef, soldOfflineAt, customerId } = parsed.data
  const orgId = access.ctx.membership.orgId
  const earlier = await earlierAttempt(orgId, clientRef, paymentMethod)
  if (earlier) return earlier
  const saved = await saveOrder({
    orderId: null,
    customer: customerId === undefined ? null : { mode: 'existing', customerId },
    removedItemIds: [],
    updatedItems: [],
    addedItems: lines.map((line) => ({
      kind: 'product' as const,
      refId: line.productId,
      quantity: line.quantity,
      displayedPriceCents: line.displayedPriceCents,
      labelTotalCents: line.labelTotalCents,
      coverage: 'sale' as const,
      soldOffline: soldOfflineAt !== undefined,
    })),
    sellerUserId: access.ctx.session.uid,
    discount: null,
  })
  if (!saved.ok) return { ok: false, error: saved.error }

  if (clientRef !== undefined) {
    const duplicate = await tagSale(orgId, saved.orderId, {
      clientRef,
      soldOfflineAt,
      paymentMethod,
    })
    if (duplicate) return duplicate
  }

  const changed = await totalChange(orgId, saved.orderId, parsed.data)
  if (changed) return changed

  const form = await closeForm(orgId, saved.orderId, parsed.data)
  if (form === null) {
    await cancelOpenOrder(orgId, saved.orderId)
    return { ok: false, error: 'O total da venda mudou. Refaça o pagamento.' }
  }
  const closed = await closeOrder(saved.orderId, form)
  if (!closed.ok) {
    await cancelOpenOrder(orgId, saved.orderId)
    revalidatePath('/orders')
    return { ok: false, error: closed.error }
  }

  const totalCents = await savedTotalCents(orgId, saved.orderId)
  revalidatePath('/pos')
  return { ok: true, orderId: saved.orderId, totalCents: totalCents ?? 0, paymentMethod }
}

const INVOICE_ISSUED = 'A nota desta venda já foi emitida. Cancele a nota em Vendas.'
const VOID_FAILED = 'Não foi possível desfazer a venda'

/**
 * @remarks Undoes a sale the device kept while offline. Usually the server
 * never saw it and there is nothing to do; when it was recorded after all (the
 * answer was lost on the way back), `void_pos_sale` undoes it with the regular
 * undo engine (stock, cash, commissions) and cancels it. The device reference
 * is the proof that this checkout made the sale, so no manager is needed; a
 * sale with an invoice is left to the invoice cancellation.
 */
export async function voidPosSale(clientRef: string): Promise<PosVoidResult> {
  const ref = z.string().min(8).max(64).safeParse(clientRef)
  if (!ref.success) return { ok: false, error: 'Venda inválida' }
  const access = await requireCan('canCharge')
  if (!access.ok) return { ok: false, error: access.error }

  const db = await sessionDb()
  const { error } = await db.rpc('void_pos_sale', {
    p_org_id: access.ctx.membership.orgId,
    p_client_ref: ref.data,
  })
  if (error) {
    return {
      ok: false,
      error: error.message.includes('invoice_issued') ? INVOICE_ISSUED : VOID_FAILED,
    }
  }
  revalidatePath('/orders')
  revalidatePath('/pos')
  return { ok: true }
}

/**
 * @remarks Issues the NFC-e of a sale the checkout just closed (automatic
 * issue or the operator's tap), reusing the regular issue. The sale stays
 * closed whatever happens: a note left in contingency or pending follows the
 * retry queue, and a refused one is issued again from the latest sales.
 */
export async function issuePosSaleNfce(
  orderId: string,
  buyerTaxId?: string,
): Promise<PosInvoiceOutcome> {
  const id = z.string().min(1).max(64).safeParse(orderId)
  if (!id.success) return invoiceOutcome(null, 'Venda inválida.')
  const form = new FormData()
  form.set('orderId', id.data)
  if (buyerTaxId) form.set('buyerTaxId', buyerTaxId)
  const issued = await issueNfce(form)
  const access = await requireCan('canCharge')
  if (!access.ok) return invoiceOutcome(null, issued.ok ? null : issued.error)
  const db = await sessionDb()
  const { data } = await db
    .from('fiscal_documents')
    .select(FISCAL_DOCUMENT_COLUMNS)
    .eq('org_id', access.ctx.membership.orgId)
    .eq('order_id', id.data)
    .order('created_at', { ascending: false })
  revalidatePath('/pos')
  const invoice = saleInvoice((data ?? []).map(fiscalDocumentFromRow))
  return invoiceOutcome(invoice, issued.ok ? null : issued.error)
}
