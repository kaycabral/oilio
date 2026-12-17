'use server'

import { computeOrderTotals, type Order, type OrderItem } from '@/domain'
import { getCatalogItemById } from '@/shared/db/catalog-item-read'
import { newId } from '@/shared/db/new-id'
import { track } from '@/shared/lib/track'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { hasClosedOrderForAppointment } from '@/shared/org/appointment-order-read'
import { getAppointmentById } from '@/shared/org/appointment-read'
import { getMemberOperationById } from '@/shared/org/member-operation-read'
import { canActOnOwnedResource, requireCan, requireOrgCtx } from '@/shared/org/membership'

import { openStartingPrice } from '@/features/orders/core/order-helpers'
import type { OrderMutationResult } from '@/features/orders/core/order-results'
import { findOpenOrderIdForAppointment } from './order-financial-read'
import {
  autoMarkCoverageDefault,
  cancelOpenOrder,
  genItemId,
  insertOrder,
  loadOpenOrder,
} from './order-write-helpers'

export async function startAttendance(appointmentId: string): Promise<OrderMutationResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }

  const orgId = r.ctx.membership.orgId

  const appointment = await getAppointmentById(orgId, appointmentId)
  if (!appointment) return { ok: false, error: 'Agendamento não encontrado' }

  if (!canActOnOwnedResource(r.ctx.membership, appointment.memberOperatorUserId ?? '')) {
    return { ok: false, error: 'Você só pode iniciar os próprios atendimentos' }
  }

  if (appointment.status === 'cancelled') {
    return { ok: false, error: 'Agendamento cancelado — abra um novo' }
  }
  if (appointment.status === 'no_show') {
    return { ok: false, error: 'Cliente marcado como ausente' }
  }

  const existingOrderId = await findOpenOrderIdForAppointment(orgId, appointmentId)
  if (existingOrderId) {
    return { ok: true, orderId: existingOrderId }
  }
  if (
    appointment.status === 'completed' &&
    (await hasClosedOrderForAppointment(orgId, appointmentId))
  ) {
    return { ok: false, error: 'Atendimento já cobrado' }
  }

  const [service, memberOperation] = await Promise.all([
    getCatalogItemById(orgId, appointment.serviceId),
    getMemberOperationById(orgId, appointment.memberOperationId),
  ])
  if (!service) return { ok: false, error: 'Serviço do agendamento não encontrado' }
  if (!memberOperation) return { ok: false, error: 'Profissional do agendamento não encontrado' }

  const initialItem: OrderItem = {
    id: genItemId(),
    kind: 'service',
    refId: service.id,
    name: service.name,
    quantity: 1,
    unitPriceCents: appointment.servicePriceCentsSnapshot,
    ...openStartingPrice(service, appointment.servicePriceCentsSnapshot),
    commission: appointment.commissionSnapshot,
    attributedUserId: memberOperation.userId,
  }

  const orderId = newId()
  const candidateOrder: Order = {
    id: orderId,
    orgId,
    unitId: appointment.unitId,
    customerId: appointment.customerId,
    appointmentId,
    status: 'open',
    items: [initialItem],
    discountCents: 0,
    closedAt: null,
    paymentMethod: null,
    subtotalCents: 0,
    totalCents: 0,
    createdAt: '',
    updatedAt: '',
  }
  const coverage = await autoMarkCoverageDefault({
    orgId,
    order: candidateOrder,
    target: initialItem,
    idx: 0,
    catalogHint: service,
  })
  const autosetSubscriptionId = coverage.covered ? coverage.subscriptionId : null

  const totals = computeOrderTotals([initialItem], 0)
  const now = new Date().toISOString()
  const order: Order = {
    ...candidateOrder,
    subtotalCents: totals.subtotalCents,
    totalCents: totals.totalCents,
    createdAt: now,
    updatedAt: now,
  }
  const createError = await insertOrder(order)
  if (createError) {
    const openedMeanwhile = await findOpenOrderIdForAppointment(orgId, appointmentId)
    if (openedMeanwhile) return { ok: true, orderId: openedMeanwhile }
    return { ok: false, error: createError }
  }

  if (autosetSubscriptionId) {
    track('order_item_coverage_autoset', {
      org_id: orgId,
      user_id: r.ctx.session.uid,
      order_id: orderId,
      item_ref_id: initialItem.refId,
      subscription_id: autosetSubscriptionId,
    })
  }

  revalidatePath('/agenda')
  revalidatePath('/orders')
  return { ok: true, orderId }
}

export async function cancelOrder(orderId: string): Promise<OrderMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return { ok: false, error: r.error }

  const orgId = r.ctx.membership.orgId
  const loaded = await loadOpenOrder(orgId, orderId)
  if (typeof loaded === 'string') return { ok: false, error: loaded }

  const cancelledError = await cancelOpenOrder(orgId, orderId)
  if (cancelledError) return { ok: false, error: cancelledError }

  revalidatePath(`/orders/${orderId}`)
  revalidatePath('/orders')
  return { ok: true, orderId }
}

export async function startAttendanceFormAction(formData: FormData): Promise<void> {
  const raw = formData.get('appointmentId')
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error('Agendamento não informado')
  }
  const res = await startAttendance(raw)
  if (!res.ok) throw new Error(res.error)
  redirect(`/orders/${res.orderId}`)
}
