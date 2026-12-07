import type { Membership } from '@/domain'
import type { BillingCycle, Tier } from '@/domain/billing/tiers'
import type { InvoiceSummary, PaymentMethodSummary } from '@/shared/billing/billing-details'
import { getDefaultPaymentMethod, listRecentInvoices } from '@/shared/billing/billing-details'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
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
  onlineBooking: OnlineBookingUsage | null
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
    onlineBooking: activeUnitId ? await loadOnlineBookingUsage(orgId, activeUnitId) : null,
  }
}

/** @remarks Free online-booking use this month and the tries it turned away. */
export type OnlineBookingUsage = { used: number; quota: number; missed: number }

async function loadOnlineBookingUsage(
  orgId: string,
  unitId: string,
): Promise<OnlineBookingUsage | null> {
  const db = await sessionDb()
  const [status] = must(await db.rpc('self_booking_status', { p_org_id: orgId, p_unit_id: unitId }))
  if (!status || status.quota === null) return null
  const monthStart = new Date()
  monthStart.setUTCDate(1)
  monthStart.setUTCHours(0, 0, 0, 0)
  const { count, error } = await db
    .from('self_booking_blocked')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('unit_id', unitId)
    .gte('blocked_at', monthStart.toISOString())
  if (error) throw new Error(error.message)
  return { used: status.used, quota: status.quota, missed: count ?? 0 }
}
