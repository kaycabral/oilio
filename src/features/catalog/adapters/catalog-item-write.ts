import 'server-only'

import { CatalogItem } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { catalogItemToRow, catalogItemUnitRows } from '@/shared/db/mappers/catalog-item'
import { toJsonValue } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { Schema } from 'effect'

const decodeCatalogItem = Schema.decodeUnknownSync(CatalogItem)

/** @remarks Validates a merged (possibly kind-switched) item before it is written. */
export function toCatalogItem(value: unknown): CatalogItem {
  return decodeCatalogItem(value)
}

async function replaceUnitRows(item: CatalogItem): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('catalog_item_units')
      .delete()
      .eq('org_id', item.orgId)
      .eq('catalog_item_id', item.id),
  )
  const rows = catalogItemUnitRows(item)
  if (rows.length > 0) must(await db.from('catalog_item_units').insert(rows))
}

export async function insertCatalogItem(item: CatalogItem): Promise<void> {
  const db = await sessionDb()
  must(await db.from('catalog_items').insert(catalogItemToRow(item)))
  await replaceUnitRows(item)
}

/** @remarks Rewrites the whole row and its unit links from `item`. */
export async function saveCatalogItem(item: CatalogItem): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('catalog_items')
      .update(catalogItemToRow(item))
      .eq('org_id', item.orgId)
      .eq('id', item.id),
  )
  await replaceUnitRows(item)
}

export async function patchCatalogItem(
  orgId: string,
  itemId: string,
  patch: TablesUpdate<'catalog_items'>,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('catalog_items')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('org_id', orgId)
      .eq('id', itemId),
  )
}

export async function deleteCatalogItemRow(orgId: string, itemId: string): Promise<void> {
  const db = await sessionDb()
  must(
    await db.from('catalog_item_units').delete().eq('org_id', orgId).eq('catalog_item_id', itemId),
  )
  must(await db.from('catalog_items').delete().eq('org_id', orgId).eq('id', itemId))
}

/** @remarks Sets the services a member operation performs (column and junction rows). */
export async function setMemberOperationServices(
  orgId: string,
  memberOperationId: string,
  catalogServiceIds: readonly string[],
): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('member_operations')
      .update({
        catalog_service_ids: toJsonValue(catalogServiceIds),
        updated_at: new Date().toISOString(),
      })
      .eq('org_id', orgId)
      .eq('id', memberOperationId),
  )
  must(
    await db
      .from('member_operation_services')
      .delete()
      .eq('org_id', orgId)
      .eq('member_operation_id', memberOperationId),
  )
  if (catalogServiceIds.length > 0) {
    must(
      await db.from('member_operation_services').insert(
        catalogServiceIds.map((serviceId) => ({
          org_id: orgId,
          member_operation_id: memberOperationId,
          service_id: serviceId,
        })),
      ),
    )
  }
}
