'use server'

import { MAX_ITEM_QUANTITY, PAYMENT_METHODS, type PaymentMethod } from '@/domain'
import { closeOrder } from '@/features/orders/adapters/close.actions'
import { cancelOpenOrder } from '@/features/orders/adapters/order-write-helpers'
import { saveOrder } from '@/features/orders/adapters/save-order.actions'
import { sessionDb } from '@/shared/db/client'
import { isFeatureEnabled } from '@/shared/flags'
import { requireCan } from '@/shared/org/membership'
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
      }),
    )
    .min(1)
    .max(MAX_LINES),
  paymentMethod: z.enum(PAYMENT_METHODS),
})

export type PosSaleInput = z.infer<typeof PosSaleInput>

export type PosSaleResult =
  | {
      readonly ok: true
      readonly orderId: string
      readonly totalCents: number
      readonly paymentMethod: PaymentMethod
    }
  | { readonly ok: false; readonly error: string }

async function closedTotalCents(orgId: string, orderId: string): Promise<number | null> {
  const db = await sessionDb()
  const { data } = await db
    .from('orders')
    .select('total_cents')
    .eq('org_id', orgId)
    .eq('id', orderId)
    .maybeSingle()
  return data?.total_cents ?? null
}

/**
 * @remarks One checkout sale = one order opened and closed in the same call,
 * attributed to the signed-in cashier. Prices are re-read from the catalog
 * (the lower of shown and current wins); stock and the cash entry follow
 * `close_order`. A sale that fails to close is cancelled, so no open order is
 * left behind.
 */
export async function completePosSale(raw: PosSaleInput): Promise<PosSaleResult> {
  if (!isFeatureEnabled('pos')) return { ok: false, error: 'Modo caixa indisponível' }
  const parsed = PosSaleInput.safeParse(raw)
  if (!parsed.success) return { ok: false, error: 'Venda inválida' }
  const access = await requireCan('canCharge')
  if (!access.ok) return { ok: false, error: access.error }

  const { lines, paymentMethod } = parsed.data
  const orgId = access.ctx.membership.orgId
  const saved = await saveOrder({
    orderId: null,
    customer: null,
    removedItemIds: [],
    updatedItems: [],
    addedItems: lines.map((line) => ({
      kind: 'product' as const,
      refId: line.productId,
      quantity: line.quantity,
      attributedUserId: access.ctx.session.uid,
      displayedPriceCents: line.displayedPriceCents,
      coverage: 'sale' as const,
    })),
    discount: null,
  })
  if (!saved.ok) return { ok: false, error: saved.error }

  const form = new FormData()
  form.set('paymentMethod', paymentMethod)
  const closed = await closeOrder(saved.orderId, form)
  if (!closed.ok) {
    await cancelOpenOrder(orgId, saved.orderId)
    revalidatePath('/orders')
    return { ok: false, error: closed.error }
  }

  const totalCents = await closedTotalCents(orgId, saved.orderId)
  revalidatePath('/pos')
  return { ok: true, orderId: saved.orderId, totalCents: totalCents ?? 0, paymentMethod }
}
