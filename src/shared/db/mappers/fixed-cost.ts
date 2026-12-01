import { FixedCost } from '@/domain/types/fixed-cost'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeFixedCost = Schema.decodeUnknownSync(FixedCost)

export function fixedCostFromRow(row: Tables<'fixed_costs'>): FixedCost {
  return decodeFixedCost({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    seriesId: row.series_id,
    name: row.name,
    category: row.category,
    amountCents: row.amount_cents,
    effectiveFrom: iso(row.effective_from),
    effectiveTo: isoOrNull(row.effective_to),
    archivedAt: isoOrNull(row.archived_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function fixedCostToRow(cost: FixedCost): TablesInsert<'fixed_costs'> {
  return {
    org_id: cost.orgId,
    id: cost.id,
    unit_id: cost.unitId,
    series_id: cost.seriesId,
    name: cost.name,
    category: cost.category,
    amount_cents: cost.amountCents,
    effective_from: cost.effectiveFrom,
    effective_to: cost.effectiveTo,
    archived_at: cost.archivedAt,
    created_at: cost.createdAt,
    updated_at: cost.updatedAt,
  }
}
