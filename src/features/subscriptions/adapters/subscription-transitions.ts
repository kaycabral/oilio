import type { Subscription, SubscriptionStatus } from '@/domain'
import type { TablesUpdate } from '@/shared/db/database.types'
import { toJsonValue } from '@/shared/db/mappers/json'

type SubscriptionPatch = TablesUpdate<'subscriptions'>

/** @remarks A paid charge settles the subscription back to active, unless it was cancelled. */
export function settledPatch(status: SubscriptionStatus, now: string): SubscriptionPatch {
  return status === 'cancelled' ? { updated_at: now } : { status: 'active', updated_at: now }
}

/** @remarks A failed charge moves the subscription to `status`; non-payment ends it. */
export function chargeFailedPatch(status: SubscriptionStatus, now: string): SubscriptionPatch {
  return status === 'cancelled_for_non_payment'
    ? {
        status,
        cancel_at_period_end: false,
        cancelled_at: now,
        next_charge_date: null,
        updated_at: now,
      }
    : { status, updated_at: now }
}

export function cancelledPatch(now: string): SubscriptionPatch {
  return {
    status: 'cancelled',
    cancel_at_period_end: false,
    cancelled_at: now,
    next_charge_date: null,
    updated_at: now,
  }
}

export function cancelScheduledPatch(reason: string | null, now: string): SubscriptionPatch {
  return { cancel_at_period_end: true, cancellation_reason: reason, updated_at: now }
}

export function reactivatedPatch(now: string): SubscriptionPatch {
  return {
    cancel_at_period_end: false,
    cancellation_reason: null,
    cancelled_at: null,
    updated_at: now,
  }
}

export function renewedPatch(
  period: { startAt: string; endAt: string },
  nextChargeDate: string,
  now: string,
): SubscriptionPatch {
  return {
    current_period: toJsonValue({ startAt: period.startAt, endAt: period.endAt, consumed: 0 }),
    next_charge_date: nextChargeDate,
    updated_at: now,
  }
}

export function planChangedPatch(plan: Subscription['plan'], now: string): SubscriptionPatch {
  return { plan: toJsonValue(plan), billing_cycle: plan.billingCycle, updated_at: now }
}
