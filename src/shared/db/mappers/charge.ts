import { Charge } from '@/domain/types/charge'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeCharge = Schema.decodeUnknownSync(Charge)

export function chargeFromRow(row: Tables<'charges'>): Charge {
  return decodeCharge({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    subscriptionId: row.subscription_id,
    customerId: row.customer_id,
    amountCents: row.amount_cents,
    periodStartAt: iso(row.period_start_at),
    periodEndAt: iso(row.period_end_at),
    dueDate: iso(row.due_date),
    status: row.status,
    attempts: row.attempts,
    paidAt: isoOrNull(row.paid_at),
    failedAt: isoOrNull(row.failed_at),
    failureReason: row.failure_reason,
    refundedAt: isoOrNull(row.refunded_at),
    lastActorUid: row.last_actor_uid,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function chargeToRow(charge: Charge): TablesInsert<'charges'> {
  return {
    org_id: charge.orgId,
    id: charge.id,
    unit_id: charge.unitId,
    subscription_id: charge.subscriptionId,
    customer_id: charge.customerId,
    amount_cents: charge.amountCents,
    period_start_at: charge.periodStartAt,
    period_end_at: charge.periodEndAt,
    due_date: charge.dueDate,
    status: charge.status,
    attempts: charge.attempts,
    paid_at: charge.paidAt,
    failed_at: charge.failedAt,
    failure_reason: charge.failureReason,
    refunded_at: charge.refundedAt,
    last_actor_uid: charge.lastActorUid,
    created_at: charge.createdAt,
    updated_at: charge.updatedAt,
  }
}
