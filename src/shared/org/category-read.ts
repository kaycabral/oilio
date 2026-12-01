import type { Category } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { categoryFromRow } from '@/shared/db/mappers/category'
import { must } from '@/shared/db/query'

export async function listCategoriesForOrg(orgId: string): Promise<Category[]> {
  const db = await sessionDb()
  const rows = must(await db.from('categories').select('*').eq('org_id', orgId).order('name'))
  return rows.map(categoryFromRow)
}

export async function getCategoryById(orgId: string, categoryId: string): Promise<Category | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('categories').select('*').eq('org_id', orgId).eq('id', categoryId).maybeSingle(),
  )
  return row ? categoryFromRow(row) : null
}
