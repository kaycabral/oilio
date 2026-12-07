import type { Membership } from '@/domain'
import type { BillingCycle, Tier } from '@/domain/billing/tiers'
import type { InvoiceSummary, PaymentMethodSummary } from '@/shared/billing/billing-details'
import { getDefaultPaymentMethod, listRecentInvoices } from '@/shared/billing/billing-details'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getOrgBilling, getUnitBilling } from '@/shared/org/billing-read'
import { hasMembershipCapability } from '@/shared/org/membership'
import 'server-only'

export type UnitBillingView = {
  tier: Tier
  status: string
  billingCycle: BillingCycle | null
  unitName: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  hasStripeCustomer: boolean
  canManageBilling: boolean
  paymentMethod: PaymentMethodSummary | null
  invoices: InvoiceSummary[]
}

const LIVE = new Set(['active', 'trialing', 'past_due'])

/** @remarks The billing of the active unit: each unit has its own subscription (#240). */
export async function loadUnitBillingView(membership: Membership): Promise<UnitBillingView> {
  const orgId = membership.orgId
  const { units, activeUnitId } = await resolveActiveUnit(membership)
  const [org, billing] = await Promise.all([
    getOrgBilling(orgId),
    activeUnitId ? getUnitBilling(orgId, activeUnitId) : Promise.resolve(null),
  ])
  const live = billing?.stripeSubscriptionId && LIVE.has(billing.status) ? billing : null

  const [paymentMethod, invoices] = org.stripeCustomerId
    ? await Promise.all([
        getDefaultPaymentMethod(org.stripeCustomerId),
        listRecentInvoices(org.stripeCustomerId),
      ])
    : [null, []]

  return {
    tier: live?.tier ?? 'free',
    status: live?.status ?? 'active',
    billingCycle: billing?.billingCycle ?? null,
    unitName: units.find((u) => u.id === activeUnitId)?.name ?? null,
    currentPeriodEnd: live?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: live?.cancelAtPeriodEnd ?? false,
    hasStripeCustomer: org.stripeCustomerId !== null,
    canManageBilling: hasMembershipCapability(membership, 'canManageBilling'),
    paymentMethod,
    invoices,
  }
}
