'use server'

import { invokeFiscalFunction } from '@/features/fiscal/adapters/invoke-fiscal-function'
import { loadOrderNfce } from '@/features/fiscal/adapters/load-nfce'
import { SALE_CANCEL_REASON, saleCancelPlan } from '@/features/fiscal/core/nfce-cancel-window'
import { nfceErrorMessage } from '@/features/fiscal/core/nfce-form'
import { loadOrderById } from '@/features/orders/adapters/order-financial-read'
import type { OrderMutationResult } from '@/features/orders/core/order-results'
import { sessionDb } from '@/shared/db/client'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { requireCanVoidSales } from '@/shared/org/membership'
import { getUnitById } from '@/shared/org/unit-read'
import { revalidatePath } from 'next/cache'

const CANCEL_ERRORS: Record<string, string> = {
  order_not_found: 'Venda não encontrada',
  order_not_closed: 'Esta venda não está fechada',
  invoice_issued:
    'Esta venda tem NF-e ou NFS-e emitida. Cancele essa nota no painel dela e depois cancele a venda.',
  commission_already_paid:
    'Não é possível cancelar: a comissão desta venda já foi paga. Fale com o gerente.',
}

export async function cancelClosedSale(orderId: string): Promise<OrderMutationResult> {
  const r = await requireCanVoidSales()
  if (!r.ok) return { ok: false, error: r.error }
  const orgId = r.ctx.membership.orgId

  const order = await loadOrderById(orgId, orderId)
  if (!order) return { ok: false, error: 'Venda não encontrada' }
  if (order.status !== 'closed') return { ok: false, error: 'Esta venda não está fechada' }

  const [nfce, unit] = await Promise.all([
    loadOrderNfce(orgId, order.unitId, orderId),
    getUnitById(orgId, order.unitId),
  ])
  const plan = saleCancelPlan(
    nfce.documents,
    unit?.address.state ?? null,
    unit?.timezone ?? 'America/Sao_Paulo',
  )
  if (plan.kind === 'blocked') return { ok: false, error: plan.message }

  if (plan.kind === 'with_nfce') {
    const outcome = await invokeFiscalFunction('nfce', {
      action: 'cancel',
      orgId,
      documentId: plan.documentId,
      reason: SALE_CANCEL_REASON,
    })
    revalidatePath(`/orders/${orderId}`)
    if (!outcome.ok) {
      const reason = nfceErrorMessage(outcome.error ?? '', outcome.message)
      return {
        ok: false,
        error: `A venda não foi cancelada porque a nota não pôde ser cancelada. ${reason}`,
      }
    }
  }

  const db = await sessionDb()
  const { error } = await db.rpc('cancel_closed_order', { p_org_id: orgId, p_order_id: orderId })
  if (error) {
    const message = CANCEL_ERRORS[error.message] ?? messageForCategory(classifyError(error))
    return {
      ok: false,
      error:
        plan.kind === 'with_nfce'
          ? `A nota foi cancelada, mas a venda não: ${message} Tente cancelar a venda de novo.`
          : message,
    }
  }

  revalidatePath(`/orders/${orderId}`)
  revalidatePath('/orders')
  revalidatePath('/agenda')
  revalidatePath('/reports')
  return { ok: true, orderId }
}
