'use server'

import { formString } from '@/shared/form-data'
import { revalidatePath } from 'next/cache'

import { hasSaleItem, type PaymentMethod } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'

import { validateClosableItems } from '@/features/orders/core/order-helpers'
import { MAX_INVOICE_NOTE, parseClosePaymentFields } from '@/features/orders/core/sale-payment'

import { requireCan, requireCanVoidSales } from '@/shared/org/membership'

import type { CloseOrderResult, OrderMutationResult } from '@/features/orders/core/order-results'
import {
  canOperateOpenOrder,
  loadOpenOrder,
  resolveCommissionAccrual,
  resolveSubscriptionConsumption,
} from './order-write-helpers'

const RPC_ERRORS: Record<string, string> = {
  order_not_found: 'Venda não encontrada',
  order_not_open: 'Venda já foi fechada ou cancelada',
  order_not_owned: 'Você só pode fechar comandas atribuídas a você',
  charge_not_allowed: 'Seu cargo não tem permissão para fechar vendas',
  order_without_items: 'Venda sem itens de venda nem consumo de assinatura',
  payment_method_required: 'Forma de pagamento é obrigatória para itens de venda',
  subscription_not_active: 'Cliente não possui assinatura ativa para o consumo marcado',
  subscription_balance_insufficient: 'Saldo insuficiente da assinatura no ciclo',
  subscription_item_not_covered:
    'Há item marcado como assinatura que não está coberto pelo plano do cliente',
  order_not_closed: 'Só uma venda fechada pode ser desfeita',
  invoice_issued: 'A nota desta venda já foi emitida. Cancele a nota antes de desfazer.',
  commission_already_paid: 'Não é possível reabrir: há comissão já paga vinculada a esta venda',
  invalid_payments: 'Forma de pagamento inválida',
  order_total_changed: 'O total da venda mudou. Confira o novo valor antes de cobrar.',
  payments_do_not_match_total: 'A soma dos pagamentos precisa ser igual ao total da venda',
  cash_received_too_low: 'O valor recebido não cobre a parte em dinheiro',
  invoice_note_too_long: `A observação passa de ${MAX_INVOICE_NOTE} caracteres`,
}

function rpcErrorMessage(error: { message: string }): string {
  return RPC_ERRORS[error.message] ?? messageForCategory(classifyError(error))
}

export type CloseOrderFormState = { ok: boolean; error?: string }
export type UndoCloseOrderFormState = { ok: boolean; error?: string }

export async function closeOrder(orderId: string, formData: FormData): Promise<CloseOrderResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return { ok: false, error: r.error }

  const fields = parseClosePaymentFields((key) => formString(formData, key))
  if (!fields.ok) return { ok: false, error: fields.error }
  const { payments, cashReceivedCents, invoiceNote, expectedTotalCents } = fields
  const paymentMethodRaw = fields.method

  const orgId = r.ctx.membership.orgId
  const loaded = await loadOpenOrder(orgId, orderId)
  if (typeof loaded === 'string') return { ok: false, error: loaded }

  if (!canOperateOpenOrder(r.ctx.membership, loaded.order.items)) {
    return { ok: false, error: 'Você só pode fechar comandas atribuídas a você' }
  }

  const itemsErr = validateClosableItems(loaded.order.items)
  if (itemsErr) return { ok: false, error: itemsErr }

  const sale = hasSaleItem(loaded.order.items)
  if (sale && !paymentMethodRaw) {
    return { ok: false, error: 'Forma de pagamento é obrigatória para itens de venda' }
  }
  const paymentMethod: PaymentMethod | null = sale ? paymentMethodRaw : null

  const consumption = await resolveSubscriptionConsumption(orgId, loaded.order, sale)
  if (typeof consumption === 'string') return { ok: false, error: consumption }

  const accrual = await resolveCommissionAccrual({
    orgId,
    unitId: loaded.order.unitId,
    paymentMethod,
  })

  const saleArgs = {
    p_payments: payments ?? undefined,
    p_cash_received_cents: cashReceivedCents ?? undefined,
  }
  const db = await sessionDb()
  const { data, error } = await db.rpc('close_order', {
    p_org_id: orgId,
    p_order_id: orderId,
    p_accrue_commissions: accrual.accrue,
    p_member_names: accrual.memberNames,
    p_payment_method: paymentMethod ?? undefined,
    p_subscription_id: consumption.subscriptionToConsume?.id,
    ...(sale ? saleArgs : {}),
    p_invoice_note: invoiceNote ?? undefined,
    p_expected_total_cents: expectedTotalCents ?? undefined,
  })
  if (error?.message === 'order_total_changed') revalidatePath('/orders', 'layout')
  if (error) return { ok: false, error: rpcErrorMessage(error) }

  revalidatePath(`/orders/${orderId}`)
  revalidatePath('/orders')
  revalidatePath('/agenda')
  revalidatePath('/reports')
  return { ok: true, orderId, commissionsGenerated: data }
}

export async function undoCloseOrder(orderId: string): Promise<OrderMutationResult> {
  const r = await requireCanVoidSales()
  if (!r.ok) return { ok: false, error: r.error }

  const db = await sessionDb()
  const { error } = await db.rpc('undo_close_order', {
    p_org_id: r.ctx.membership.orgId,
    p_order_id: orderId,
  })
  if (error) return { ok: false, error: rpcErrorMessage(error) }

  revalidatePath(`/orders/${orderId}`)
  revalidatePath('/orders')
  revalidatePath('/agenda')
  revalidatePath('/reports')
  return { ok: true, orderId }
}

export async function closeOrderFormAction(
  _prev: CloseOrderFormState,
  formData: FormData,
): Promise<CloseOrderFormState> {
  const orderId = formData.get('orderId')
  if (typeof orderId !== 'string' || orderId.length === 0) {
    return { ok: false, error: 'Venda não informada' }
  }
  const res = await closeOrder(orderId, formData)
  return res.ok ? { ok: true } : { ok: false, error: res.error }
}

export async function undoCloseOrderFormAction(
  _prev: UndoCloseOrderFormState,
  formData: FormData,
): Promise<UndoCloseOrderFormState> {
  const orderId = formData.get('orderId')
  if (typeof orderId !== 'string' || orderId.length === 0) {
    return { ok: false, error: 'Venda não informada' }
  }
  const res = await undoCloseOrder(orderId)
  return res.ok ? { ok: true } : { ok: false, error: res.error }
}
