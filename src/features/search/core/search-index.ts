import {
  catalogSearchFields,
  formatQuantityWithUnit,
  isCatalogProduct,
  matchesSearch,
  MEASURE_UNIT_SYMBOL,
  measureUnitOf,
  resolveCatalogItemForUnit,
  searchWords,
  stockAt,
  type CatalogItem,
  type Customer,
} from '@/domain'
import { formatBRLFromCents } from '@cbrl/br/money'

export type SearchEntryKind = 'item' | 'customer'

export type SearchEntry = {
  kind: SearchEntryKind
  id: string
  title: string
  detail: string
  fields: (string | null)[]
  href: string | null
}

export const MAX_SEARCH_RESULTS_PER_KIND = 8

function itemDetail(item: CatalogItem, priceCents: number, unitId: string | null): string {
  const detail = baseDetail(item, priceCents, unitId)
  return item.active ? detail : `Inativo · ${detail}`
}

function baseDetail(item: CatalogItem, priceCents: number, unitId: string | null): string {
  if (!isCatalogProduct(item)) return `Serviço · ${formatBRLFromCents(priceCents)}`
  if (priceCents === 0)
    return `Sem preço · Estoque ${formatQuantityWithUnit(stockAt(item, unitId), measureUnitOf(item))}`
  const unit = measureUnitOf(item)
  const price =
    unit === 'un'
      ? formatBRLFromCents(priceCents)
      : `${formatBRLFromCents(priceCents)}/${MEASURE_UNIT_SYMBOL[unit]}`
  return `${price} · Estoque ${formatQuantityWithUnit(stockAt(item, unitId), unit)}`
}

/** @remarks Items offered in the unit, priced for it (a price check). A member who manages the catalog also finds inactive items (a scanned product waits inactive until priced) and opens them in the catalog; anyone else sees only active items, read-only. */
export function catalogEntries(
  items: readonly CatalogItem[],
  unitId: string | null,
  canManageCatalog: boolean,
): SearchEntry[] {
  return items
    .filter((item) => (canManageCatalog || item.active) && !item.archivedAt)
    .filter((item) => unitId === null || item.unitIds.includes(unitId))
    .map((item) => {
      const { priceCents } = unitId ? resolveCatalogItemForUnit(item, unitId) : item
      return {
        kind: 'item' as const,
        id: item.id,
        title: item.name,
        detail: itemDetail(item, priceCents, unitId),
        fields: catalogSearchFields(item),
        href: canManageCatalog ? `/catalog?edit=${encodeURIComponent(item.id)}` : null,
      }
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))
}

export function customerEntries(
  customers: readonly Pick<Customer, 'id' | 'name' | 'mobile'>[],
): SearchEntry[] {
  return customers
    .map((c) => ({
      kind: 'customer' as const,
      id: c.id,
      title: c.name,
      detail: c.mobile,
      fields: [c.name, c.mobile],
      href: `/customers?q=${encodeURIComponent(c.name)}`,
    }))
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))
}

/** @remarks Entries of each kind matching every word of the query, capped per kind; an empty query returns nothing so the palette shows only pages and actions. */
export function searchEntries(
  entries: readonly SearchEntry[],
  query: string,
  limit = MAX_SEARCH_RESULTS_PER_KIND,
): Record<SearchEntryKind, SearchEntry[]> {
  const result: Record<SearchEntryKind, SearchEntry[]> = { item: [], customer: [] }
  const words = searchWords(query)
  if (words.length === 0) return result
  for (const entry of entries) {
    const bucket = result[entry.kind]
    if (bucket.length < limit && matchesSearch(words, entry.fields)) bucket.push(entry)
  }
  return result
}
