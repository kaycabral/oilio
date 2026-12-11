'use server'

import { assertFreeQuota } from '@/shared/billing/free-quota'
import { revalidatePath } from 'next/cache'

import {
  buildPlanSnapshot,
  type Charge,
  computeBillingPeriod,
  lawfulPriceCents as computeLawfulPrice,
  DEFAULT_UNIT_TIMEZONE,
  type Subscription,
} from '@/domain'

import { sessionDb } from '@/shared/db/client'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'

import {
  applySubscriptionTransition,
  attemptWrite,
  getSubscriptionById,
  updateSubscription,
} from '@/features/subscriptions/adapters/subscription-store'
import {
  cancelScheduledPatch,
  planChangedPatch,
  reactivatedPatch,
} from '@/features/subscriptions/adapters/subscription-transitions'
import {
  parseCreateForm,
  resolveVigenciaStart,
} from '@/features/subscriptions/core/subscription-form'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getCustomerUserId, listCustomerIdsInUnit } from '@/shared/org/customer-read'
import { requireCan, requireRecurringCan } from '@/shared/org/membership'
import { getSubscriptionPlanById } from '@/shared/org/subscription-plan-read'
import { planAvailableInUnit } from './load-subscription-form'

import type {
  ChargeMutationResult,
  SubscriptionMutationResult,
} from '@/features/subscriptions/core/subscription-results'
export type {
  ChargeMutationResult,
  SubscriptionMutationResult,
} from '@/features/subscriptions/core/subscription-results'

const ACTIVE_SUBSCRIPTION_STATUSES = ['active', 'past_due'] as const
const ALREADY_SUBSCRIBED = 'Cliente já possui assinatura ativa — cancele antes de criar nova'

async function customerHasActiveSubscription(orgId: string, customerId: string): Promise<boolean> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('subscriptions')
      .select('id')
      .eq('org_id', orgId)
      .eq('customer_id', customerId)
      .in('status', [...ACTIVE_SUBSCRIPTION_STATUSES])
      .limit(1),
  )
  return rows.length > 0
}

export async function createSubscription(formData: FormData): Promise<SubscriptionMutationResult> {
  const r = await requireRecurringCan('canManageSubscriptions')
  if (!r.ok) return r
  const parsed = parseCreateForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const { units, activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  if (!activeUnitId) {
    return { ok: false, error: 'Nenhuma unidade ativa — crie uma unidade antes de assinar' }
  }
  const unitTimezone = units.find((u) => u.id === activeUnitId)?.timezone ?? DEFAULT_UNIT_TIMEZONE

  const orgId = r.ctx.membership.orgId
  const quotaError = await assertFreeQuota(orgId, 'subscriptions')
  if (quotaError) return { ok: false, error: quotaError }

  const [customerUserId, plan, unitCustomerIds] = await Promise.all([
    getCustomerUserId(orgId, parsed.customerId),
    getSubscriptionPlanById(orgId, parsed.planId),
    listCustomerIdsInUnit(orgId, activeUnitId),
  ])
  if (!customerUserId || !unitCustomerIds.has(parsed.customerId)) {
    return { ok: false, error: 'Cliente não encontrado nesta unidade' }
  }
  if (!plan) return { ok: false, error: 'Plano não encontrado' }

  if (!plan.active) return { ok: false, error: 'Plano está inativo' }
  if (plan.archivedAt) {
    return { ok: false, error: 'Plano foi descontinuado e não aceita novas adesões' }
  }
  if (!planAvailableInUnit(plan, activeUnitId)) {
    return { ok: false, error: 'Plano não está disponível nesta unidade' }
  }

  if (await customerHasActiveSubscription(orgId, parsed.customerId)) {
    return { ok: false, error: ALREADY_SUBSCRIBED }
  }

  const startAt = resolveVigenciaStart(parsed.startDate, unitTimezone)
  const period = computeBillingPeriod(startAt, parsed.billingCycle)
  const now = new Date().toISOString()

  const subId = newId()
  const chargeId = newId()
  const lawful = computeLawfulPrice(parsed.displayedPriceCents, plan.priceCents)
  const planSnapshot = buildPlanSnapshot(plan, {
    billingCycle: parsed.billingCycle,
    priceCents: lawful,
  })
  const actorId = r.ctx.session.uid

  const subscription: Subscription = {
    id: subId,
    orgId,
    unitId: activeUnitId,
    customerId: parsed.customerId,
    customerUserId,
    plan: planSnapshot,
    status: 'active',
    currentPeriod: { startAt: period.startAt, endAt: period.endAt, consumed: 0 },
    cancelAtPeriodEnd: false,
    nextChargeDate: period.endAt,
    pastDueCycles: 0,
    pastDueThreshold: 2,
    cancellationReason: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  }
  const charge: Charge = {
    id: chargeId,
    orgId,
    unitId: activeUnitId,
    subscriptionId: subId,
    customerId: parsed.customerId,
    amountCents: lawful,
    periodStartAt: period.startAt,
    periodEndAt: period.endAt,
    dueDate: period.startAt,
    status: 'paid',
    attempts: 1,
    paidAt: now,
    failedAt: null,
    failureReason: null,
    refundedAt: null,
    lastActorUid: actorId,
    createdAt: now,
    updatedAt: now,
  }

  const outcome = await attemptWrite(() =>
    applySubscriptionTransition({
      orgId,
      subscriptionId: subId,
      subscriptionPatch: null,
      newSubscription: subscription,
      newCharge: charge,
    }),
  )
  if (!outcome.ok) {
    if (await customerHasActiveSubscription(orgId, parsed.customerId)) {
      return { ok: false, error: ALREADY_SUBSCRIBED }
    }
    return { ok: false, error: outcome.error }
  }
  revalidatePath('/subscriptions')
  return { ok: true, subscriptionId: subId }
}

export async function cancelSubscription(
  subscriptionId: string,
  reason: string | null,
): Promise<ChargeMutationResult> {
  const r = await requireCan('canManageSubscriptions')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const sub = await getSubscriptionById(orgId, subscriptionId)
  if (!sub) return { ok: false, error: 'Assinatura não encontrada' }
  if (sub.status === 'cancelled') return { ok: false, error: 'Assinatura já cancelada' }

  const scheduled = await attemptWrite(() =>
    updateSubscription(
      orgId,
      subscriptionId,
      cancelScheduledPatch(reason?.trim() || null, new Date().toISOString()),
    ),
  )
  if (!scheduled.ok) return { ok: false, error: scheduled.error }

  revalidatePath('/subscriptions')
  revalidatePath(`/subscriptions/${subscriptionId}`)
  return { ok: true }
}

export async function changeSubscriptionPlan(
  subscriptionId: string,
  newPlanId: string,
): Promise<ChargeMutationResult> {
  const r = await requireRecurringCan('canManageSubscriptions')
  if (!r.ok) return r

  const trimmedPlanId = newPlanId.trim()
  if (!trimmedPlanId) return { ok: false, error: 'Plano de destino é obrigatório' }

  const orgId = r.ctx.membership.orgId
  const [sub, plan] = await Promise.all([
    getSubscriptionById(orgId, subscriptionId),
    getSubscriptionPlanById(orgId, trimmedPlanId),
  ])
  if (!sub) return { ok: false, error: 'Assinatura não encontrada' }
  if (sub.status === 'cancelled') {
    return { ok: false, error: 'Assinatura cancelada — não é possível trocar de plano' }
  }
  if (sub.plan.planId === trimmedPlanId) {
    return { ok: false, error: 'Assinatura já está nesse plano' }
  }
  if (!plan) return { ok: false, error: 'Plano de destino não encontrado' }
  if (!plan.active || plan.archivedAt) {
    return { ok: false, error: 'Plano de destino está inativo' }
  }
  if (!planAvailableInUnit(plan, sub.unitId)) {
    return { ok: false, error: 'Plano de destino não está disponível nesta unidade' }
  }

  const planSnapshot = buildPlanSnapshot(plan, { billingCycle: sub.plan.billingCycle })

  const changed = await attemptWrite(() =>
    updateSubscription(
      orgId,
      subscriptionId,
      planChangedPatch(planSnapshot, new Date().toISOString()),
    ),
  )
  if (!changed.ok) return { ok: false, error: changed.error }

  revalidatePath('/subscriptions')
  revalidatePath(`/subscriptions/${subscriptionId}`)
  return { ok: true }
}

export async function reactivateSubscription(
  subscriptionId: string,
): Promise<ChargeMutationResult> {
  const r = await requireRecurringCan('canManageSubscriptions')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const sub = await getSubscriptionById(orgId, subscriptionId)
  if (!sub) return { ok: false, error: 'Assinatura não encontrada' }
  if (!sub.cancelAtPeriodEnd)
    return { ok: false, error: 'Assinatura não está marcada para cancelar' }
  if (sub.status === 'cancelled') return { ok: false, error: 'Assinatura já encerrada' }

  const reactivated = await attemptWrite(() =>
    updateSubscription(orgId, subscriptionId, reactivatedPatch(new Date().toISOString())),
  )
  if (!reactivated.ok) return { ok: false, error: reactivated.error }

  revalidatePath('/subscriptions')
  revalidatePath(`/subscriptions/${subscriptionId}`)
  return { ok: true }
}
