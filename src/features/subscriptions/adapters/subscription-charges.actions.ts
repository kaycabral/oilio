'use server'

import { type Charge, computeBillingPeriod } from '@/domain'
import {
  nextChargeAfterFailure,
  nextSubscriptionStatusAfterFailure,
} from '@/features/subscriptions/core/charge-failure'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { dispatchNotificationReactions } from '@/features/notifications/adapters/reactor-dispatch'
import {
  attemptTransition,
  attemptWrite,
  deleteSubscriptionRow,
  getChargeById,
  getSubscriptionById,
  retryWhileStale,
  updateSubscription,
} from '@/features/subscriptions/adapters/subscription-store'
import {
  cancelledPatch,
  chargeFailedPatch,
  renewedPatch,
  settledPatch,
} from '@/features/subscriptions/adapters/subscription-transitions'
import { isForeignKeyViolation } from '@/shared/db/errors'
import { newId } from '@/shared/db/new-id'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { requireCan, requireRecurringCan } from '@/shared/org/membership'

import type { ChargeMutationResult } from '@/features/subscriptions/core/subscription-results'

const CHANGED_MEANWHILE: ChargeMutationResult = {
  ok: false,
  error: 'A assinatura mudou ao mesmo tempo. Tente de novo.',
}

export async function markChargePaid(chargeId: string): Promise<ChargeMutationResult> {
  return retryWhileStale(() => markChargePaidOnce(chargeId), CHANGED_MEANWHILE)
}

async function markChargePaidOnce(chargeId: string): Promise<ChargeMutationResult | 'stale'> {
  const r = await requireRecurringCan('canManageSubscriptions')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const charge = await getChargeById(orgId, chargeId)
  if (!charge) return { ok: false, error: 'Cobrança não encontrada' }
  if (charge.status === 'paid') return { ok: false, error: 'Cobrança já marcada como paga' }
  if (charge.status === 'refunded' || charge.status === 'cancelled') {
    return { ok: false, error: 'Cobrança não pode ser marcada como paga (estornada/cancelada)' }
  }

  const sub = await getSubscriptionById(orgId, charge.subscriptionId)
  if (!sub) return { ok: false, error: 'Assinatura vinculada não encontrada' }

  const actorId = r.ctx.session.uid
  const now = new Date().toISOString()

  const outcome = await attemptTransition({
    orgId,
    subscriptionId: charge.subscriptionId,
    subscriptionPatch: settledPatch(sub.status, now),
    charge: {
      id: chargeId,
      patch: {
        status: 'paid',
        paid_at: now,
        failed_at: null,
        failure_reason: null,
        attempts: charge.attempts + 1,
        last_actor_uid: actorId,
        updated_at: now,
      },
    },
    expected: { chargeUpdatedAt: charge.updatedAt, subscriptionUpdatedAt: sub.updatedAt },
  })
  if ('stale' in outcome) return 'stale'
  if (!outcome.ok) return { ok: false, error: outcome.error }
  revalidatePath('/subscriptions')
  revalidatePath(`/subscriptions/${charge.subscriptionId}`)
  return { ok: true }
}

export async function markChargeFailed(
  chargeId: string,
  reason: string | null,
): Promise<ChargeMutationResult> {
  return retryWhileStale(() => markChargeFailedOnce(chargeId, reason), CHANGED_MEANWHILE)
}

async function markChargeFailedOnce(
  chargeId: string,
  reason: string | null,
): Promise<ChargeMutationResult | 'stale'> {
  const r = await requireRecurringCan('canManageSubscriptions')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const charge = await getChargeById(orgId, chargeId)
  if (!charge) return { ok: false, error: 'Cobrança não encontrada' }
  if (charge.status === 'paid') return { ok: false, error: 'Cobrança já liquidada' }
  if (charge.status === 'refunded' || charge.status === 'cancelled') {
    return { ok: false, error: 'Cobrança não pode ser marcada como falha' }
  }

  const sub = await getSubscriptionById(orgId, charge.subscriptionId)
  if (!sub) return { ok: false, error: 'Assinatura vinculada não encontrada' }

  const actorId = r.ctx.session.uid
  const subscriptionId = charge.subscriptionId
  const now = new Date().toISOString()
  const nextCharge = nextChargeAfterFailure(charge.attempts)
  const subStatus = nextSubscriptionStatusAfterFailure(sub.status, charge.attempts)
  const failureReason = reason?.trim() || null

  async function dispatchFailureNotification(): Promise<void> {
    await dispatchNotificationReactions('subscription.charge_failed', actorId, {
      reason: failureReason ?? 'manual_mark',
      orgId,
      subscriptionId,
    })
  }

  const outcome = await attemptTransition({
    orgId,
    subscriptionId,
    subscriptionPatch: chargeFailedPatch(subStatus, now),
    charge: {
      id: chargeId,
      patch: {
        status: nextCharge.status,
        failed_at: now,
        failure_reason: failureReason,
        attempts: nextCharge.attempts,
        last_actor_uid: actorId,
        updated_at: now,
      },
    },
    expected: { chargeUpdatedAt: charge.updatedAt, subscriptionUpdatedAt: sub.updatedAt },
  })
  if ('stale' in outcome) return 'stale'
  if (!outcome.ok) return { ok: false, error: outcome.error }
  await dispatchFailureNotification()
  revalidatePath('/subscriptions')
  revalidatePath(`/subscriptions/${subscriptionId}`)
  return { ok: true }
}

export async function renewSubscription(subscriptionId: string): Promise<ChargeMutationResult> {
  return retryWhileStale(() => renewSubscriptionOnce(subscriptionId), CHANGED_MEANWHILE)
}

async function renewSubscriptionOnce(
  subscriptionId: string,
): Promise<ChargeMutationResult | 'stale'> {
  const r = await requireRecurringCan('canManageSubscriptions')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const sub = await getSubscriptionById(orgId, subscriptionId)
  if (!sub) return { ok: false, error: 'Assinatura não encontrada' }
  if (sub.status === 'cancelled') return { ok: false, error: 'Assinatura cancelada não renova' }

  const now = new Date().toISOString()

  if (sub.cancelAtPeriodEnd) {
    const cancelled = await attemptWrite(() =>
      updateSubscription(orgId, subscriptionId, cancelledPatch(now)),
    )
    if (!cancelled.ok) return { ok: false, error: cancelled.error }
    revalidatePath('/subscriptions')
    revalidatePath(`/subscriptions/${subscriptionId}`)
    return { ok: true }
  }

  const nextPeriod = computeBillingPeriod(sub.currentPeriod.endAt, sub.plan.billingCycle)
  const chargeId = newId()

  const charge: Charge = {
    id: chargeId,
    orgId,
    unitId: sub.unitId,
    subscriptionId,
    customerId: sub.customerId,
    amountCents: sub.plan.priceCents,
    periodStartAt: nextPeriod.startAt,
    periodEndAt: nextPeriod.endAt,
    dueDate: nextPeriod.startAt,
    status: 'scheduled',
    attempts: 0,
    paidAt: null,
    failedAt: null,
    failureReason: null,
    refundedAt: null,
    lastActorUid: null,
    createdAt: now,
    updatedAt: now,
  }

  const actorId = r.ctx.session.uid

  async function dispatchRenewalNotification(): Promise<void> {
    await dispatchNotificationReactions('subscription.activated', actorId, {
      orgId,
      subscriptionId,
    })
  }

  const outcome = await attemptTransition({
    orgId,
    subscriptionId,
    subscriptionPatch: renewedPatch(nextPeriod, nextPeriod.endAt, now),
    newCharge: charge,
    expected: { subscriptionUpdatedAt: sub.updatedAt },
  })
  if ('stale' in outcome) return 'stale'
  if (!outcome.ok) return { ok: false, error: outcome.error }
  await dispatchRenewalNotification()
  revalidatePath('/subscriptions')
  revalidatePath(`/subscriptions/${subscriptionId}`)
  return { ok: true }
}

export async function deleteSubscription(subscriptionId: string): Promise<ChargeMutationResult> {
  const r = await requireCan('canManageSubscriptions')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId

  try {
    await deleteSubscriptionRow(orgId, subscriptionId)
  } catch (err) {
    if (isForeignKeyViolation(err)) {
      return {
        ok: false,
        error: 'Não é possível excluir esta assinatura: há cobranças vinculadas a ela.',
      }
    }
    return { ok: false as const, error: messageForCategory(classifyError(err)) }
  }

  revalidatePath('/subscriptions')
  redirect('/subscriptions')
}
