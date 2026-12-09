import { CatalogItem, isCatalogProduct } from '@/domain/types/catalog-item'
import { DEFAULT_MEASURE_UNIT, measureUnitOf } from '@/domain/types/measure-unit'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull, toJsonOrNull, toJsonValue } from '@/shared/db/mappers/json'

const decodeCatalogItem = (value: unknown) => CatalogItem.parse(value)

type CatalogItemRow = Tables<'catalog_items'>

function kindFields(row: CatalogItemRow): Record<string, unknown> {
  if (row.kind === 'product') {
    return {
      sku: row.sku,
      unitStock: row.unit_stock,
      measureUnit: row.measure_unit,
      gtin14: row.gtin14,
      ...(row.ncm === null ? {} : { ncm: row.ncm }),
      ...(row.cest === null ? {} : { cest: row.cest }),
      ...(row.fiscal === null ? {} : { fiscal: row.fiscal }),
      ...(row.reconciliation_pending === null
        ? {}
        : { reconciliationPending: row.reconciliation_pending }),
      ...(row.reconciliation_last_attempt === null
        ? {}
        : { reconciliationLastAttempt: iso(row.reconciliation_last_attempt) }),
    }
  }
  return {
    durationMinutes: row.duration_minutes,
    requiredResources: row.required_resources,
    ...(row.fiscal === null ? {} : { fiscal: row.fiscal }),
  }
}

export function catalogItemFromRow(row: CatalogItemRow): CatalogItem {
  return decodeCatalogItem({
    id: row.id,
    orgId: row.org_id,
    kind: row.kind,
    name: row.name,
    categoryId: row.category_id,
    priceCents: row.price_cents,
    commission: row.commission,
    unitIds: row.unit_ids,
    unitOverrides: row.unit_overrides,
    publicVisible: row.public_visible,
    priceVisibility: row.price_visibility,
    active: row.active,
    archivedAt: isoOrNull(row.archived_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    ...kindFields(row),
  })
}

export function catalogItemToRow(item: CatalogItem): TablesInsert<'catalog_items'> {
  const base = {
    org_id: item.orgId,
    id: item.id,
    kind: item.kind,
    name: item.name,
    category_id: item.categoryId,
    price_cents: item.priceCents,
    price_visibility: item.priceVisibility,
    active: item.active,
    archived_at: item.archivedAt,
    commission: toJsonOrNull(item.commission),
    unit_ids: toJsonValue(item.unitIds),
    unit_overrides: toJsonOrNull(item.unitOverrides),
    public_visible: item.publicVisible,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  }
  if (isCatalogProduct(item)) {
    return {
      ...base,
      duration_minutes: null,
      sku: item.sku,
      unit_stock: toJsonValue(item.unitStock),
      measure_unit: measureUnitOf(item),
      gtin14: item.gtin14,
      ncm: item.ncm ?? null,
      cest: item.cest ?? null,
      fiscal: toJsonOrNull(item.fiscal ?? null),
      reconciliation_pending: item.reconciliationPending ?? null,
      reconciliation_last_attempt: item.reconciliationLastAttempt ?? null,
      required_resources: null,
    }
  }
  return {
    ...base,
    duration_minutes: item.durationMinutes,
    sku: null,
    unit_stock: {},
    measure_unit: DEFAULT_MEASURE_UNIT,
    gtin14: null,
    ncm: null,
    cest: null,
    fiscal: toJsonOrNull(item.fiscal ?? null),
    reconciliation_pending: null,
    reconciliation_last_attempt: null,
    required_resources: toJsonValue(item.requiredResources),
  }
}

export function catalogItemUnitRows(item: CatalogItem): TablesInsert<'catalog_item_units'>[] {
  return item.unitIds.map((unitId) => ({
    org_id: item.orgId,
    catalog_item_id: item.id,
    unit_id: unitId,
  }))
}
