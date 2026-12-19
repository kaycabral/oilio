import { isCatalogProduct, stockAt, type CatalogItem } from '@/domain'
import { isPlaceholderName } from '@/features/catalog/core/scan'

export const CATALOG_STATUS_FILTERS = [
  'active',
  'inactive',
  'unpriced',
  'unnamed',
  'out-of-stock',
  'negative-stock',
  'no-barcode',
  'no-ncm',
] as const

export type CatalogStatusFilter = (typeof CATALOG_STATUS_FILTERS)[number]

export const CATALOG_STATUS_LABELS: Record<CatalogStatusFilter, string> = {
  active: 'Ativos',
  inactive: 'Inativos',
  unpriced: 'Sem preço',
  unnamed: 'Sem nome (aguardando)',
  'out-of-stock': 'Sem estoque',
  'negative-stock': 'Estoque a conferir',
  'no-barcode': 'Sem código de barras',
  'no-ncm': 'Sem NCM',
}

export function normalizeStatusFilter(value: string | undefined): CatalogStatusFilter | 'all' {
  return CATALOG_STATUS_FILTERS.find((status) => status === value) ?? 'all'
}

/**
 * @remarks "Sem nome" is a scanned product still carrying its placeholder name;
 * stock and barcode filters only match products, since services have neither.
 * Stock is the unit's (`null` = every unit); a negative count is a count to check.
 */
export function matchesStatus(
  item: CatalogItem,
  status: CatalogStatusFilter | 'all',
  unitId: string | null = null,
): boolean {
  switch (status) {
    case 'all':
      return true
    case 'active':
      return item.active
    case 'inactive':
      return !item.active
    case 'unpriced':
      return item.priceCents === 0
    case 'unnamed':
      return (
        isCatalogProduct(item) && item.gtin14 !== null && isPlaceholderName(item.name, item.gtin14)
      )
    case 'out-of-stock':
      return isCatalogProduct(item) && stockAt(item, unitId) <= 0
    case 'negative-stock':
      return isCatalogProduct(item) && stockAt(item, unitId) < 0
    case 'no-barcode':
      return isCatalogProduct(item) && item.gtin14 === null
    case 'no-ncm':
      return isCatalogProduct(item) && !item.ncm
  }
}
