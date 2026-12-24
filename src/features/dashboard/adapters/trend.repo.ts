import type { Order } from '@/domain'
import type { DashboardFilters } from '@/features/dashboard/core/filters'
import {
  type SubscriptionActivation,
  type TrendPoint,
  bucketByLocalDay,
  listLocalDays,
} from '@/features/dashboard/core/trend'
import { sessionDb } from '@/shared/db/client'
import { orderFromRow } from '@/shared/db/mappers/order'
import { chunkIds, readAllPages, uniqueIds } from '@/shared/db/query'
import 'server-only'

async function loadClosedOrders(orgId: string, filters: DashboardFilters): Promise<Order[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db
      .from('orders')
      .select('*')
      .eq('org_id', orgId)
      .eq('status', 'closed')
      .gte('closed_at', filters.fromUtc)
      .lt('closed_at', filters.toUtcExclusive)
    if (filters.unitId !== null) query = query.eq('unit_id', filters.unitId)
    return query.order('id').range(from, to)
  })
  return rows.map(orderFromRow)
}

async function loadSubscriptionsActivatedInWindow(
  orgId: string,
  filters: DashboardFilters,
): Promise<SubscriptionActivation[]> {
  const db = await sessionDb()
  const subs = await readAllPages((from, to) => {
    let query = db.from('subscriptions').select('id, created_at').eq('org_id', orgId)
    if (filters.unitId !== null) query = query.eq('unit_id', filters.unitId)
    return query.order('id').range(from, to)
  })
  if (subs.length === 0) return []
  const chunks = await Promise.all(
    chunkIds(uniqueIds(subs.map((s) => s.id))).map((ids) =>
      readAllPages((from, to) =>
        db
          .from('charges')
          .select('subscription_id, period_start_at')
          .eq('org_id', orgId)
          .in('subscription_id', ids)
          .order('id')
          .range(from, to),
      ),
    ),
  )
  const charges = chunks.flat()
  const firstPeriodBySub = new Map<string, number>()
  for (const charge of charges) {
    const at = Date.parse(charge.period_start_at)
    const prev = firstPeriodBySub.get(charge.subscription_id)
    if (prev === undefined || at < prev) firstPeriodBySub.set(charge.subscription_id, at)
  }
  const from = Date.parse(filters.fromUtc)
  const to = Date.parse(filters.toUtcExclusive)
  return subs
    .map((s) => firstPeriodBySub.get(s.id) ?? Date.parse(s.created_at))
    .filter((at) => at >= from && at < to)
    .map((at) => ({ activatedAt: new Date(at).toISOString() }))
}

export async function loadDashboardTrend(
  orgId: string,
  orgTimezone: string,
  filters: DashboardFilters,
): Promise<TrendPoint[]> {
  const dayList = listLocalDays(filters.fromDate, filters.toDate, orgTimezone)

  const [orders, subs] = await Promise.all([
    loadClosedOrders(orgId, filters),
    loadSubscriptionsActivatedInWindow(orgId, filters),
  ])

  return bucketByLocalDay(orders, subs, orgTimezone, dayList)
}
