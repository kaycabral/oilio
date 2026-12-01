import { Subscription } from '@/domain/types/subscription'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull, toJsonValue } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeSubscription = Schema.decodeUnknownSync(Subscription)

export function subscriptionFromRow(row: Tables<'subscriptions'>): Subscription {
  return decodeSubscription({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    customerId: row.customer_id,
    customerUserId: row.customer_user_id,
    status: row.status,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    nextChargeDate: isoOrNull(row.next_charge_date),
    pastDueCycles: row.past_due_cycles,
    pastDueThreshold: row.past_due_threshold,
    cancellationReason: row.cancellation_reason,
    cancelledAt: isoOrNull(row.cancelled_at),
    plan: row.plan,
    currentPeriod: row.current_period,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function subscriptionToRow(subscription: Subscription): TablesInsert<'subscriptions'> {
  return {
    org_id: subscription.orgId,
    id: subscription.id,
    unit_id: subscription.unitId,
    customer_id: subscription.customerId,
    customer_user_id: subscription.customerUserId,
    status: subscription.status,
    billing_cycle: subscription.plan.billingCycle,
    cancel_at_period_end: subscription.cancelAtPeriodEnd,
    next_charge_date: subscription.nextChargeDate,
    past_due_cycles: subscription.pastDueCycles,
    past_due_threshold: subscription.pastDueThreshold,
    cancellation_reason: subscription.cancellationReason,
    cancelled_at: subscription.cancelledAt,
    plan: toJsonValue(subscription.plan),
    current_period: toJsonValue(subscription.currentPeriod),
    created_at: subscription.createdAt,
    updated_at: subscription.updatedAt,
  }
}
