import { FixedCostOverride } from '@/domain/types/fixed-cost'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeFixedCostOverride = Schema.decodeUnknownSync(FixedCostOverride)

export function fixedCostOverrideFromRow(row: Tables<'fixed_cost_overrides'>): FixedCostOverride {
  return decodeFixedCostOverride({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    seriesId: row.series_id,
    month: row.month,
    amountCents: row.amount_cents,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function fixedCostOverrideToRow(
  override: FixedCostOverride,
): TablesInsert<'fixed_cost_overrides'> {
  return {
    org_id: override.orgId,
    id: override.id,
    unit_id: override.unitId,
    series_id: override.seriesId,
    month: override.month,
    amount_cents: override.amountCents,
    created_at: override.createdAt,
    updated_at: override.updatedAt,
  }
}
