import { z } from 'zod'

import { NonNegativeInt } from '@/domain/value-objects'
import { ProductFiscal } from './fiscal'
import { MeasureUnit } from './measure-unit'
import { CommissionRule } from './member-operation'
import { ServicePriceVisibility, normalizeServicePriceVisibility } from './service'

export const CATALOG_ITEM_KINDS = ['service', 'product'] as const
export const CatalogItemKind = z.literal(CATALOG_ITEM_KINDS)
export type CatalogItemKind = z.infer<typeof CatalogItemKind>

const CatalogItemBaseFields = {
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  categoryId: z.string().nullable(),
  priceCents: NonNegativeInt,
  commission: CommissionRule.nullable(),
  unitId: z.string(),
  publicVisible: z.boolean(),
  priceVisibility: ServicePriceVisibility,
  active: z.boolean(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
}

export const CatalogServiceItem = z.object({
  ...CatalogItemBaseFields,
  kind: z.literal('service'),
  durationMinutes: NonNegativeInt,
  requiredResources: z.array(z.string()),
  fiscal: ProductFiscal.nullable().optional(),
})
export type CatalogServiceItem = z.infer<typeof CatalogServiceItem>

export const CatalogProductItem = z.object({
  ...CatalogItemBaseFields,
  kind: z.literal('product'),
  sku: z.string().nullable(),
  code: z.string().optional(),
  ncm: z
    .string()
    .regex(/^\d{8}$/)
    .nullable()
    .optional(),
  cest: z
    .string()
    .regex(/^\d{7}$/)
    .nullable()
    .optional(),
  fiscal: ProductFiscal.nullable().optional(),
  unitStock: z.record(z.string(), z.number()),
  measureUnit: MeasureUnit.optional(),
  gtin14: z.string().nullable(),
  commissionMinTotalCents: z.number().int().positive().nullable().optional(),
})
export type CatalogProductItem = z.infer<typeof CatalogProductItem>

export const CatalogItem = z.union([CatalogServiceItem, CatalogProductItem])
export type CatalogItem = z.infer<typeof CatalogItem>

export const CatalogItemChanges = z
  .object({
    ...CatalogItemBaseFields,
    kind: CatalogItemKind,
    durationMinutes: NonNegativeInt,
    requiredResources: z.array(z.string()),
    sku: z.string().nullable(),
    ncm: z.string().nullable(),
    cest: z.string().nullable(),
    fiscal: ProductFiscal.nullable(),
    unitStock: z.record(z.string(), z.number()),
    measureUnit: MeasureUnit,
    gtin14: z.string().nullable(),
    commissionMinTotalCents: z.number().int().positive().nullable(),
  })
  .partial()
export type CatalogItemChanges = z.infer<typeof CatalogItemChanges>

export function isCatalogService(item: CatalogItem): item is CatalogServiceItem {
  return item.kind === 'service'
}

/** @remarks A service priced "a partir de": the catalog price is the minimum and the final value is set at the sale. */
export function hasStartingPrice(item: Pick<CatalogItem, 'kind' | 'priceVisibility'>): boolean {
  return item.kind === 'service' && item.priceVisibility === 'starting_at'
}

/** @remarks What a catalog search matches: the name and, for a product, its Oilio item code, SKU and barcode. */
export function catalogSearchFields(item: CatalogItem): (string | null)[] {
  return isCatalogProduct(item)
    ? [item.name, item.code ?? null, item.sku, item.gtin14]
    : [item.name]
}

/**
 * @remarks Stock is counted per unit and may be negative: a sale never waits on
 * the count, so a negative figure flags a count to check. `null` sums every unit.
 */
export function stockAt(item: CatalogProductItem, unitId: string | null): number {
  if (unitId !== null) return item.unitStock[unitId] ?? 0
  return Object.values(item.unitStock).reduce((acc, qty) => acc + qty, 0)
}

export function withStockAt(
  unitStock: Readonly<Record<string, number>>,
  unitId: string,
  quantity: number,
): Record<string, number> {
  return { ...unitStock, [unitId]: quantity }
}

export function isCatalogProduct(item: CatalogItem): item is CatalogProductItem {
  return item.kind === 'product'
}

export function normalizeCatalogItemKind(value: unknown): CatalogItemKind {
  return value === 'product' ? 'product' : 'service'
}

export function catalogItemTerms(item: CatalogItem): {
  priceCents: number
  durationMinutes: number
  commission: CommissionRule | null
  commissionMinTotalCents: number | null
} {
  return {
    priceCents: item.priceCents,
    durationMinutes: isCatalogService(item) ? item.durationMinutes : 0,
    commission: item.commission,
    commissionMinTotalCents: isCatalogProduct(item) ? (item.commissionMinTotalCents ?? null) : null,
  }
}

export const PublicCatalogItem = z.object({
  id: z.string(),
  kind: CatalogItemKind,
  name: z.string(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  requiredResources: z.array(z.string()),
  priceCents: z.number().nullable(),
  startingPrice: z.boolean().optional(),
  durationMinutes: z.number().nullable(),
})
export type PublicCatalogItem = z.infer<typeof PublicCatalogItem>

export function toPublicCatalogItem(
  item: CatalogItem,
  categoryNameById?: ReadonlyMap<string, string>,
): PublicCatalogItem {
  const priceVisibility = normalizeServicePriceVisibility(item.priceVisibility)
  return {
    id: item.id,
    kind: item.kind,
    name: item.name,
    categoryId: item.categoryId,
    categoryName:
      item.categoryId !== null ? (categoryNameById?.get(item.categoryId) ?? null) : null,
    requiredResources: isCatalogService(item) ? item.requiredResources : [],
    priceCents: priceVisibility === 'on_request' ? null : item.priceCents,
    startingPrice: hasStartingPrice(item),
    durationMinutes: isCatalogService(item) ? item.durationMinutes : null,
  }
}
