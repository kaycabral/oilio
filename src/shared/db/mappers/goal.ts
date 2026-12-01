import { Goal } from '@/domain/types/goal'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeGoal = Schema.decodeUnknownSync(Goal)

export function goalFromRow(row: Tables<'goals'>): Goal {
  return decodeGoal({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    period: row.period,
    type: row.type,
    targetCents: row.target_cents,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function goalToRow(goal: Goal): TablesInsert<'goals'> {
  return {
    org_id: goal.orgId,
    id: goal.id,
    unit_id: goal.unitId,
    period: goal.period,
    type: goal.type,
    target_cents: goal.targetCents,
    created_at: goal.createdAt,
    updated_at: goal.updatedAt,
  }
}
