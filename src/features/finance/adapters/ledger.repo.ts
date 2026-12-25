import 'server-only'

import { classifyLedger, DEFAULT_UNIT_TIMEZONE, type LedgerEntry, type LedgerFact } from '@/domain'
import {
  readActiveFixedCosts,
  readFixedCostOverrides,
} from '@/features/finance/adapters/fixed-costs.repo'
import { expandFixedCosts } from '@/features/finance/core/expand-fixed-costs'
import { sessionDb } from '@/shared/db/client'
import { chargeFromRow } from '@/shared/db/mappers/charge'
import { commissionFromRow } from '@/shared/db/mappers/commission'
import { orderFromRow } from '@/shared/db/mappers/order'
import { readAllPages } from '@/shared/db/query'
import { listUnitTimezones } from '@/shared/org/unit-read'

export type LedgerWindow = {
  readonly orgId: string
  readonly fromIso: string
  readonly toIso: string
}

async function readOrderFacts(window: LedgerWindow): Promise<LedgerFact[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('orders')
      .select('*')
      .eq('org_id', window.orgId)
      .eq('status', 'closed')
      .gte('closed_at', window.fromIso)
      .lt('closed_at', window.toIso)
      .order('id')
      .range(from, to),
  )
  const facts: LedgerFact[] = []
  for (const order of rows.map(orderFromRow)) {
    if (order.status !== 'closed') continue
    facts.push({
      kind: 'order_closed',
      order: {
        id: order.id,
        orgId: order.orgId,
        unitId: order.unitId,
        closedAt: order.closedAt,
        items: order.items,
      },
    })
  }
  return facts
}

async function readCommissionFacts(window: LedgerWindow): Promise<LedgerFact[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('commissions')
      .select('*')
      .eq('org_id', window.orgId)
      .gte('created_at', window.fromIso)
      .lt('created_at', window.toIso)
      .order('id')
      .range(from, to),
  )
  return rows.map((row) => ({ kind: 'commission', commission: commissionFromRow(row) }))
}

async function readChargeFacts(window: LedgerWindow): Promise<LedgerFact[]> {
  const db = await sessionDb()
  const [paid, refunded] = await Promise.all([
    readAllPages((from, to) =>
      db
        .from('charges')
        .select('*')
        .eq('org_id', window.orgId)
        .in('status', ['paid', 'refunded'])
        .gte('paid_at', window.fromIso)
        .lt('paid_at', window.toIso)
        .order('id')
        .range(from, to),
    ),
    readAllPages((from, to) =>
      db
        .from('charges')
        .select('*')
        .eq('org_id', window.orgId)
        .eq('status', 'refunded')
        .gte('refunded_at', window.fromIso)
        .lt('refunded_at', window.toIso)
        .order('id')
        .range(from, to),
    ),
  ])
  return [
    ...paid.map((row): LedgerFact => ({
      kind: 'charge_succeeded',
      charge: chargeFromRow(row),
    })),
    ...refunded.map((row): LedgerFact => ({
      kind: 'charge_refunded',
      charge: chargeFromRow(row),
    })),
  ]
}

/** @remarks
 * The org ledger of a window, derived from the state tables: closed orders
 * (by `closed_at`), commissions (by `created_at`), charges paid or refunded in
 * the window, and the fixed costs expanded over it. An undone close leaves no
 * trace (the order is open again and its commissions are gone).
 */
export async function readOrgLedger(window: LedgerWindow): Promise<LedgerEntry[]> {
  const groups = await Promise.all([
    readOrderFacts(window),
    readCommissionFacts(window),
    readChargeFacts(window),
    readFixedCostFacts(window),
  ])
  return classifyLedger(groups.flat())
}

async function readFixedCostFacts(window: LedgerWindow): Promise<LedgerFact[]> {
  const [costs, overrides, unitTimezones] = await Promise.all([
    readActiveFixedCosts(window.orgId),
    readFixedCostOverrides(window.orgId),
    listUnitTimezones(window.orgId),
  ])
  if (costs.length === 0) return []

  const tzByUnit = new Map(unitTimezones.map((u) => [u.id, u.timezone]))
  const facts = expandFixedCosts({
    fromIso: window.fromIso,
    toIso: window.toIso,
    costs,
    overrides,
    timezoneForUnit: (unitId) => tzByUnit.get(unitId) ?? DEFAULT_UNIT_TIMEZONE,
  })
  return facts.map((fixedCost) => ({ kind: 'fixed_cost', fixedCost }))
}
