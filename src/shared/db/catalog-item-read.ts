import 'server-only'

import type { CatalogItem } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { catalogItemFromRow } from '@/shared/db/mappers/catalog-item'
import { must, readAllPages } from '@/shared/db/query'

export type ListCatalogItemsOptions = {
  readonly activeOnly?: boolean
  readonly excludeArchived?: boolean
  readonly categoryId?: string
  readonly unitIds?: readonly string[]
}

export async function listCatalogItems(
  orgId: string,
  options: ListCatalogItemsOptions = {},
): Promise<CatalogItem[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db.from('catalog_items').select('*').eq('org_id', orgId)
    if (options.activeOnly) query = query.eq('active', true)
    if (options.activeOnly || options.excludeArchived) query = query.is('archived_at', null)
    if (options.categoryId !== undefined) query = query.eq('category_id', options.categoryId)
    if (options.unitIds !== undefined) query = query.in('unit_id', [...options.unitIds])
    return query.order('name').order('id').range(from, to)
  })
  return rows.map(catalogItemFromRow)
}

export async function getCatalogItemById(
  orgId: string,
  itemId: string,
): Promise<CatalogItem | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('catalog_items').select('*').eq('org_id', orgId).eq('id', itemId).maybeSingle(),
  )
  return row ? catalogItemFromRow(row) : null
}

export async function listCatalogItemIds(orgId: string, unitId: string): Promise<string[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('catalog_items')
      .select('id')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .order('id')
      .range(from, to),
  )
  return rows.map((r) => r.id)
}

export async function countActiveCatalogItemsInCategory(
  orgId: string,
  categoryId: string,
): Promise<number> {
  return countCatalogItemsInCategory(orgId, categoryId, { activeOnly: true })
}

export async function countCatalogItemsInCategory(
  orgId: string,
  categoryId: string,
  options: { activeOnly?: boolean } = {},
): Promise<number> {
  const db = await sessionDb()
  let query = db
    .from('catalog_items')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('category_id', categoryId)
  if (options.activeOnly) query = query.is('archived_at', null)
  const { count, error } = await query
  if (error) throw error
  return count ?? 0
}
