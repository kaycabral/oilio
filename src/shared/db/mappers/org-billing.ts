import { StoredOrgBilling } from '@/domain/types/org-billing'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'

const decodeOrgBilling = (value: unknown) => StoredOrgBilling.parse(value)

export function orgBillingFromRow(row: Tables<'org_billing'>): StoredOrgBilling {
  return decodeOrgBilling({
    id: row.id,
    orgId: row.org_id,
    tier: row.tier,
    status: row.status,
    billingCycle: row.billing_cycle,
    unitQuantity: row.unit_quantity,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    currentPeriodEnd: isoOrNull(row.current_period_end),
    cancelAtPeriodEnd: row.cancel_at_period_end,
    paymentDueSince: isoOrNull(row.payment_due_since),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function orgBillingToRow(billing: StoredOrgBilling): TablesInsert<'org_billing'> {
  return {
    org_id: billing.orgId,
    id: billing.id,
    tier: billing.tier,
    status: billing.status,
    billing_cycle: billing.billingCycle ?? null,
    unit_quantity: billing.unitQuantity,
    stripe_customer_id: billing.stripeCustomerId ?? null,
    stripe_subscription_id: billing.stripeSubscriptionId ?? null,
    current_period_end: billing.currentPeriodEnd ?? null,
    cancel_at_period_end: billing.cancelAtPeriodEnd,
    payment_due_since: billing.paymentDueSince ?? null,
    created_at: billing.createdAt,
    updated_at: billing.updatedAt,
  }
}
