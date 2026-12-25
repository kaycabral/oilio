import type { Appointment, Order, Subscription } from '@/domain'
import type { DashboardFilters } from '@/features/dashboard/core/filters'
import {
  type DashboardKpis,
  computeOccupancyPct,
  subscriptionMrrCents,
  sumOrderTotals,
} from '@/features/dashboard/core/kpis'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { orderFromRow } from '@/shared/db/mappers/order'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { readAllPages } from '@/shared/db/query'
import 'server-only'

async function loadSubscriptionsByStatus(
  orgId: string,
  status: Subscription['status'],
  unitId: string | null,
): Promise<Subscription[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db.from('subscriptions').select('*').eq('org_id', orgId).eq('status', status)
    if (unitId !== null) query = query.eq('unit_id', unitId)
    return query.order('id').range(from, to)
  })
  return rows.map(subscriptionFromRow)
}

type QueryWindow = {
  fromUtc: string
  toUtcExclusive: string
  unitId: string | null
}

async function loadClosedOrdersInWindow(orgId: string, win: QueryWindow): Promise<Order[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db
      .from('orders')
      .select('*')
      .eq('org_id', orgId)
      .eq('status', 'closed')
      .gte('closed_at', win.fromUtc)
      .lt('closed_at', win.toUtcExclusive)
    if (win.unitId !== null) query = query.eq('unit_id', win.unitId)
    return query.order('id').range(from, to)
  })
  return rows.map(orderFromRow)
}

async function loadAppointmentsInWindow(orgId: string, win: QueryWindow): Promise<Appointment[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .gte('start_at', win.fromUtc)
      .lt('start_at', win.toUtcExclusive)
    if (win.unitId !== null) query = query.eq('unit_id', win.unitId)
    return query.order('id').range(from, to)
  })
  return rows.map(appointmentFromRow)
}

export async function loadDashboardKpis(
  orgId: string,
  filters: DashboardFilters,
): Promise<DashboardKpis> {
  const currentWindow: QueryWindow = {
    fromUtc: filters.fromUtc,
    toUtcExclusive: filters.toUtcExclusive,
    unitId: filters.unitId,
  }
  const previousWindow: QueryWindow = {
    fromUtc: filters.previousFromUtc,
    toUtcExclusive: filters.previousToUtcExclusive,
    unitId: filters.unitId,
  }

  const [activeSubsRows, recoveringSubsRows, ordersCurrent, ordersPrev, apptsCurrent, apptsPrev] =
    await Promise.all([
      loadSubscriptionsByStatus(orgId, 'active', filters.unitId),
      loadSubscriptionsByStatus(orgId, 'past_due', filters.unitId),
      loadClosedOrdersInWindow(orgId, currentWindow),
      loadClosedOrdersInWindow(orgId, previousWindow),
      loadAppointmentsInWindow(orgId, currentWindow),
      loadAppointmentsInWindow(orgId, previousWindow),
    ])

  const activeSubs = [...activeSubsRows, ...recoveringSubsRows]
  const mrrCents = activeSubs.reduce((acc, s) => acc + subscriptionMrrCents(s), 0)

  const revenueCurrent = sumOrderTotals(ordersCurrent)
  const revenuePrev = sumOrderTotals(ordersPrev)
  const avgCurrent = ordersCurrent.length ? Math.round(revenueCurrent / ordersCurrent.length) : 0
  const avgPrev = ordersPrev.length ? Math.round(revenuePrev / ordersPrev.length) : 0

  return {
    mrrCents: { value: mrrCents, previousValue: null },
    arrCents: { value: mrrCents * 12, previousValue: null },
    activeSubscribers: { value: activeSubs.length, previousValue: null },
    revenueCents: { value: revenueCurrent, previousValue: revenuePrev },
    occupancyPct: {
      value: computeOccupancyPct(apptsCurrent),
      previousValue: computeOccupancyPct(apptsPrev),
    },
    averageTicketCents: { value: avgCurrent, previousValue: avgPrev },
  }
}
