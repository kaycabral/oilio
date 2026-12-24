import 'server-only'

import { CatalogItem } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { catalogItemToRow } from '@/shared/db/mappers/catalog-item'
import { toJsonValue } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import type { z } from 'zod'

const decodeCatalogItem = (value: unknown) => CatalogItem.parse(value)

function customMessage(issues: readonly z.core.$ZodIssue[]): string | null {
  for (const issue of issues) {
    if (issue.code === 'custom') return issue.message
    if (issue.code === 'invalid_union') {
      const nested = customMessage(issue.errors.flat())
      if (nested) return nested
    }
  }
  return null
}

/** @remarks Like {@link toCatalogItem}, but returns the domain's message instead of throwing. */
export function safeCatalogItem(value: unknown): CatalogItem | string {
  const parsed = CatalogItem.safeParse(value)
  if (parsed.success) return parsed.data
  return customMessage(parsed.error.issues) ?? 'Dados do item inválidos.'
}

/** @remarks Validates a merged (possibly kind-switched) item before it is written. */
export function toCatalogItem(value: unknown): CatalogItem {
  return decodeCatalogItem(value)
}

function rowWithoutUnit(item: CatalogItem) {
  const { unit_id: _unitId, ...row } = catalogItemToRow(item)
  return row
}

export async function insertCatalogItem(item: CatalogItem): Promise<void> {
  const db = await sessionDb()
  must(await db.from('catalog_items').insert(catalogItemToRow(item)))
}

/** @remarks Rewrites the whole row from `item`; the unit never changes. */
export async function saveCatalogItem(item: CatalogItem): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('catalog_items')
      .update(rowWithoutUnit(item))
      .eq('org_id', item.orgId)
      .eq('id', item.id),
  )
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
      .update({ ...patch })
      .eq('org_id', orgId)
      .eq('id', itemId),
  )
}

export async function deleteCatalogItemRow(orgId: string, itemId: string): Promise<void> {
  const db = await sessionDb()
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
