import type { Commission, LiquidationStatus, Order } from '@/domain'
import type { CashReportRange } from '@/features/cash/core/range'
import {
  type CommissionsSectionData,
  shapeCommissionsSection,
} from '@/features/reports/core/commissions'
import { sessionDb } from '@/shared/db/client'
import { commissionFromRow } from '@/shared/db/mappers/commission'
import { orderFromRow } from '@/shared/db/mappers/order'
import { readAllPages } from '@/shared/db/query'
import { listOrgMembers } from '@/shared/org/membership'
import 'server-only'

async function loadCommissionsInWindow(
  orgId: string,
  range: CashReportRange,
): Promise<Commission[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('commissions')
      .select('*')
      .eq('org_id', orgId)
      .gte('created_at', range.fromIso)
      .lte('created_at', range.toIso)
      .order('created_at')
      .order('id')
      .range(from, to),
  )
  return rows.map(commissionFromRow)
}

async function loadClosedOrdersInWindow(orgId: string, range: CashReportRange): Promise<Order[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('orders')
      .select('*')
      .eq('org_id', orgId)
      .eq('status', 'closed')
      .gte('closed_at', range.fromIso)
      .lte('closed_at', range.toIso)
      .order('id')
      .range(from, to),
  )
  return rows.map(orderFromRow)
}

export async function loadCommissionsSectionData(args: {
  orgId: string
  range: CashReportRange
  unitId: string | null
  memberFilter: string | null
  statusFilter: LiquidationStatus | null
}): Promise<CommissionsSectionData> {
  const { orgId, range, unitId, memberFilter, statusFilter } = args

  const [members, allCommissions, allClosedOrders] = await Promise.all([
    listOrgMembers(orgId),
    loadCommissionsInWindow(orgId, range),
    loadClosedOrdersInWindow(orgId, range),
  ])

  return shapeCommissionsSection({
    members: members.map((m) => ({ userId: m.userId, name: m.name })),
    allCommissions,
    allClosedOrders,
    unitId,
    memberFilter,
    statusFilter,
  })
}
