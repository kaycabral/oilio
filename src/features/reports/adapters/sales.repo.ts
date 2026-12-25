import { type CashMovement, type CashMovementTotals, computeMovementTotals } from '@/domain'
import type { CashReportRange } from '@/features/cash/core/range'
import { sessionDb } from '@/shared/db/client'
import { cashMovementFromRow } from '@/shared/db/mappers/cash-movement'
import { readAllPages } from '@/shared/db/query'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import 'server-only'

async function loadMovementsInWindow(
  orgId: string,
  range: CashReportRange,
): Promise<CashMovement[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('cash_movements')
      .select('*')
      .eq('org_id', orgId)
      .gte('created_at', range.fromIso)
      .lte('created_at', range.toIso)
      .order('created_at')
      .order('id')
      .range(from, to),
  )
  return rows.map(cashMovementFromRow)
}

export type SalesSectionData = {
  movements: CashMovement[]
  totals: CashMovementTotals
  unitNameById: Record<string, string>
}

export async function loadSalesSectionData(args: {
  orgId: string
  range: CashReportRange
  unitId: string | null
}): Promise<SalesSectionData> {
  const { orgId, range, unitId } = args

  const [units, allMovements] = await Promise.all([
    listUnitsForOrg(orgId),
    loadMovementsInWindow(orgId, range),
  ])

  const movements = allMovements.filter((m) => m.unitId === unitId)

  const totals = computeMovementTotals(movements)
  const unitNameById: Record<string, string> = Object.fromEntries(units.map((u) => [u.id, u.name]))

  return { movements, totals, unitNameById }
}
