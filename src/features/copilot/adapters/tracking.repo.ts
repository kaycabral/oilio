import type { Charge, Commission, Order, Subscription } from '@/domain'
import type { GoalPeriodWindow } from '@/features/copilot/core/tracking'
import { isActiveSubscription, subscriptionMrrCents } from '@/features/dashboard/core/kpis'
import { sessionDb } from '@/shared/db/client'
import { chargeFromRow } from '@/shared/db/mappers/charge'
import { commissionFromRow } from '@/shared/db/mappers/commission'
import { orderFromRow } from '@/shared/db/mappers/order'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { readAllPages } from '@/shared/db/query'
import 'server-only'

async function loadClosedOrders(
  orgId: string,
  unitId: string,
  window: GoalPeriodWindow,
): Promise<Order[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('orders')
      .select('*')
      .eq('org_id', orgId)
      .eq('status', 'closed')
      .gte('closed_at', window.fromIso)
      .lte('closed_at', window.toIso)
      .eq('unit_id', unitId)
      .order('id')
      .range(from, to),
  )
  return rows.map(orderFromRow)
}

async function loadCommissionsInWindow(
  orgId: string,
  window: GoalPeriodWindow,
): Promise<Commission[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('commissions')
      .select('*')
      .eq('org_id', orgId)
      .gte('created_at', window.fromIso)
      .lte('created_at', window.toIso)
      .order('id')
      .range(from, to),
  )
  return rows.map(commissionFromRow)
}

async function loadPaidChargesInWindow(
  orgId: string,
  unitId: string,
  window: GoalPeriodWindow,
): Promise<Charge[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('charges')
      .select('*')
      .eq('org_id', orgId)
      .eq('status', 'paid')
      .gte('paid_at', window.fromIso)
      .lte('paid_at', window.toIso)
      .eq('unit_id', unitId)
      .order('id')
      .range(from, to),
  )
  return rows.map(chargeFromRow)
}

async function loadSubscriptionsForUnit(orgId: string, unitId: string): Promise<Subscription[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('subscriptions')
      .select('*')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .order('id')
      .range(from, to),
  )
  return rows.map(subscriptionFromRow)
}

export type GoalActuals = {
  revenueCents: number
  commissionCents: number
  mrrCents: number
}

export async function loadGoalActuals(
  orgId: string,
  unitId: string,
  window: GoalPeriodWindow,
): Promise<GoalActuals> {
  const [orders, charges, commissions, subscriptions] = await Promise.all([
    loadClosedOrders(orgId, unitId, window),
    loadPaidChargesInWindow(orgId, unitId, window),
    loadCommissionsInWindow(orgId, window),
    loadSubscriptionsForUnit(orgId, unitId),
  ])

  const orderRevenueCents = orders.reduce((acc, o) => acc + o.totalCents, 0)

  const recurringRevenueCents = charges.reduce((acc, c) => acc + c.amountCents, 0)

  const orderIds = new Set(orders.map((o) => o.id))
  const commissionCents = commissions
    .filter((c) => orderIds.has(c.orderId))
    .reduce((acc, c) => acc + c.amountCents, 0)

  const mrrCents = subscriptions
    .filter(isActiveSubscription)
    .reduce((acc, s) => acc + subscriptionMrrCents(s), 0)

  return {
    revenueCents: orderRevenueCents + recurringRevenueCents,
    commissionCents,
    mrrCents,
  }
}
