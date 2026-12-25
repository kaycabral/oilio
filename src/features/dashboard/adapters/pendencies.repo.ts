import type { Order } from '@/domain'
import {
  type DashboardPendencies,
  selectInactiveCustomerPendencies,
  selectOpenOrderPendencies,
} from '@/features/dashboard/core/pendencies'
import { sessionDb } from '@/shared/db/client'
import { orderFromRow } from '@/shared/db/mappers/order'
import { readAllPages } from '@/shared/db/query'
import { listActiveCustomersInUnit } from '@/shared/org/customer-read'
import 'server-only'

async function loadOpenOrders(orgId: string, unitId: string | null): Promise<Order[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db.from('orders').select('*').eq('org_id', orgId).eq('status', 'open')
    if (unitId) query = query.eq('unit_id', unitId)
    return query.order('id').range(from, to)
  })
  return rows.map(orderFromRow)
}

export async function loadDashboardPendencies(
  orgId: string,
  unitId: string | null,
  now: Date = new Date(),
): Promise<DashboardPendencies> {
  const [orders, enrichedCustomers] = await Promise.all([
    loadOpenOrders(orgId, unitId),
    listActiveCustomersInUnit(orgId, unitId),
  ])
  const sortedCustomers = enrichedCustomers
    .slice()
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .slice(0, 50)

  return {
    openOrders: selectOpenOrderPendencies(orders, now),
    inactiveCustomers: selectInactiveCustomerPendencies(sortedCustomers, now),
  }
}
