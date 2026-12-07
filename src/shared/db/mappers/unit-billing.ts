import { StoredUnitBilling } from '@/domain/types/unit-billing'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'

export function unitBillingFromRow(row: Tables<'unit_billing'>): StoredUnitBilling {
  return StoredUnitBilling.parse({
    orgId: row.org_id,
    unitId: row.unit_id,
    tier: row.tier,
    status: row.status,
    billingCycle: row.billing_cycle,
    stripeSubscriptionId: row.stripe_subscription_id,
    currentPeriodEnd: isoOrNull(row.current_period_end),
    cancelAtPeriodEnd: row.cancel_at_period_end,
    paymentDueSince: isoOrNull(row.payment_due_since),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function unitBillingToRow(billing: StoredUnitBilling): TablesInsert<'unit_billing'> {
  return {
    org_id: billing.orgId,
    unit_id: billing.unitId,
    tier: billing.tier,
    status: billing.status,
    billing_cycle: billing.billingCycle,
    stripe_subscription_id: billing.stripeSubscriptionId,
    current_period_end: billing.currentPeriodEnd,
    cancel_at_period_end: billing.cancelAtPeriodEnd,
    payment_due_since: billing.paymentDueSince,
    created_at: billing.createdAt,
    updated_at: billing.updatedAt,
  }
}
