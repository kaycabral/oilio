import type { Category } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { categoryFromRow } from '@/shared/db/mappers/category'
import { must } from '@/shared/db/query'

/** @remarks The categories offered in a unit; none when there is no unit. */
export async function listCategoriesForUnit(
  orgId: string,
  unitId: string | null,
): Promise<Category[]> {
  if (unitId === null) return []
  const db = await sessionDb()
  const rows = must(
    await db
      .from('categories')
      .select('*')
      .eq('org_id', orgId)
      .contains('unit_ids', JSON.stringify([unitId]))
      .order('name'),
  )
  return rows.map(categoryFromRow)
}

export async function getCategoryById(orgId: string, categoryId: string): Promise<Category | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('categories').select('*').eq('org_id', orgId).eq('id', categoryId).maybeSingle(),
  )
  return row ? categoryFromRow(row) : null
}
