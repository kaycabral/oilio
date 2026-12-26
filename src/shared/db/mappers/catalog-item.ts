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
      code: row.code,
      unitStock: row.unit_stock,
      measureUnit: row.measure_unit,
      gtin14: row.gtin14,
      ...(row.commission_min_total_cents === null
        ? {}
        : { commissionMinTotalCents: row.commission_min_total_cents }),
      ...(row.ncm === null ? {} : { ncm: row.ncm }),
      ...(row.cest === null ? {} : { cest: row.cest }),
      ...(row.fiscal === null ? {} : { fiscal: row.fiscal }),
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
    unitId: row.unit_id,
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
    unit_id: item.unitId,
    public_visible: item.publicVisible,
    created_at: item.createdAt,
  }
  if (isCatalogProduct(item)) {
    return {
      ...base,
      duration_minutes: null,
      sku: item.sku,
      unit_stock: toJsonValue(item.unitStock),
      measure_unit: measureUnitOf(item),
      gtin14: item.gtin14,
      commission_min_total_cents: item.commissionMinTotalCents ?? null,
      ncm: item.ncm ?? null,
      cest: item.cest ?? null,
      fiscal: toJsonOrNull(item.fiscal ?? null),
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
    commission_min_total_cents: null,
    ncm: null,
    cest: null,
    fiscal: toJsonOrNull(item.fiscal ?? null),
    required_resources: toJsonValue(item.requiredResources),
  }
}
