import 'server-only'

import type { FixedCost, FixedCostOverride } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { fixedCostFromRow } from '@/shared/db/mappers/fixed-cost'
import { fixedCostOverrideFromRow } from '@/shared/db/mappers/fixed-cost-override'
import { must } from '@/shared/db/query'

export async function getFixedCostById(orgId: string, id: string): Promise<FixedCost | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('fixed_costs').select('*').eq('org_id', orgId).eq('id', id).maybeSingle(),
  )
  return row ? fixedCostFromRow(row) : null
}

export async function getFixedCostOverride(
  orgId: string,
  seriesId: string,
  month: string,
): Promise<FixedCostOverride | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('fixed_cost_overrides')
      .select('*')
      .eq('org_id', orgId)
      .eq('series_id', seriesId)
      .eq('month', month)
      .maybeSingle(),
  )
  return row ? fixedCostOverrideFromRow(row) : null
}

export async function readActiveFixedCosts(orgId: string): Promise<FixedCost[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('fixed_costs')
      .select('*')
      .eq('org_id', orgId)
      .is('archived_at', null)
      .order('unit_id')
      .order('series_id')
      .order('effective_from'),
  )
  return rows.map(fixedCostFromRow)
}

export async function readFixedCostOverrides(orgId: string): Promise<FixedCostOverride[]> {
  const db = await sessionDb()
  const rows = must(await db.from('fixed_cost_overrides').select('*').eq('org_id', orgId))
  return rows.map(fixedCostOverrideFromRow)
}

export async function listActiveFixedCostsForUnit(
  orgId: string,
  unitId: string,
): Promise<FixedCost[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('fixed_costs')
      .select('*')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .is('archived_at', null)
      .order('name')
      .order('effective_from'),
  )
  return rows.map(fixedCostFromRow)
}
