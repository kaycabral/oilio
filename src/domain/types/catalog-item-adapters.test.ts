import { describe, expect, it } from 'vitest'
import {
  catalogItemTerms,
  isCatalogProduct,
  isCatalogService,
  normalizeCatalogItemKind,
  toPublicCatalogItem,
  type CatalogProductItem,
  type CatalogServiceItem,
} from './catalog-item'

function buildServiceItem(overrides: Partial<CatalogServiceItem> = {}): CatalogServiceItem {
  return {
    id: 's1',
    orgId: 't1',
    kind: 'service',
    name: 'Corte',
    categoryId: 'cat-cabelo',
    priceCents: 5000,
    commission: { kind: 'percentage', value: 40 },
    unitId: 'u1',
    publicVisible: true,
    priceVisibility: 'visible',
    active: true,
    archivedAt: null,
    durationMinutes: 30,
    requiredResources: ['cadeira'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function buildProductItem(overrides: Partial<CatalogProductItem> = {}): CatalogProductItem {
  return {
    id: 'p1',
    orgId: 't1',
    kind: 'product',
    name: 'Pomada',
    categoryId: null,
    priceCents: 3500,
    commission: null,
    unitId: 'u1',
    publicVisible: false,
    priceVisibility: 'visible',
    active: true,
    archivedAt: null,
    sku: 'POM-01',
    unitStock: { u1: 40 },
    gtin14: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('catalogItemTerms', () => {
  it('returns the price, duration and commission of a service', () => {
    expect(catalogItemTerms(buildServiceItem())).toEqual({
      priceCents: 5000,
      durationMinutes: 30,
      commission: { kind: 'percentage', value: 40 },
      commissionMinTotalCents: null,
    })
  })

  it('gives a product a zero duration', () => {
    expect(catalogItemTerms(buildProductItem())).toEqual({
      priceCents: 3500,
      durationMinutes: 0,
      commission: null,
      commissionMinTotalCents: null,
    })
  })

  it('carries the commission minimum of a product (#174)', () => {
    expect(
      catalogItemTerms(buildProductItem({ commissionMinTotalCents: 5000 })).commissionMinTotalCents,
    ).toBe(5000)
  })
})

describe('toPublicCatalogItem', () => {
  it('projects a service with its price/duration and the public allowlist', () => {
    const pub = toPublicCatalogItem(buildServiceItem({ priceCents: 7000 }))
    expect(Object.keys(pub).sort()).toEqual(
      [
        'categoryId',
        'categoryName',
        'durationMinutes',
        'id',
        'kind',
        'name',
        'priceCents',
        'requiredResources',
        'startingPrice',
      ].sort(),
    )
    expect(pub.kind).toBe('service')
    expect(pub.priceCents).toBe(7000)
    expect(pub.startingPrice).toBe(false)
    expect(pub.durationMinutes).toBe(30)
  })

  it('flags a "a partir de" service and keeps its minimum public', () => {
    const pub = toPublicCatalogItem(
      buildServiceItem({ priceCents: 20000, priceVisibility: 'starting_at' }),
    )
    expect(pub.priceCents).toBe(20000)
    expect(pub.startingPrice).toBe(true)
  })

  it('resolves categoryName from the label map', () => {
    const pub = toPublicCatalogItem(buildServiceItem(), new Map([['cat-cabelo', 'Cabelo']]))
    expect(pub.categoryId).toBe('cat-cabelo')
    expect(pub.categoryName).toBe('Cabelo')
  })

  it('leaves categoryName null when the item has no category', () => {
    const pub = toPublicCatalogItem(
      buildProductItem({ categoryId: null }),
      new Map([['cat-cabelo', 'Cabelo']]),
    )
    expect(pub.categoryName).toBeNull()
  })

  it('leaves categoryName null when the id is absent from the map (archived/deleted)', () => {
    const pub = toPublicCatalogItem(
      buildServiceItem({ categoryId: 'cat-gone' }),
      new Map([['cat-cabelo', 'Cabelo']]),
    )
    expect(pub.categoryName).toBeNull()
  })

  it('leaves categoryName null when no label map is provided (legacy callers)', () => {
    const pub = toPublicCatalogItem(buildServiceItem())
    expect(pub.categoryName).toBeNull()
  })

  it('projects a product with null durationMinutes and empty requiredResources', () => {
    const pub = toPublicCatalogItem(buildProductItem())
    expect(pub.kind).toBe('product')
    expect(pub.durationMinutes).toBeNull()
    expect(pub.requiredResources).toEqual([])
    expect(pub.priceCents).toBe(3500)
  })

  it("renders priceCents=null when priceVisibility='on_request'", () => {
    const pub = toPublicCatalogItem(buildServiceItem({ priceVisibility: 'on_request' }))
    expect(pub.priceCents).toBeNull()
    expect(pub.durationMinutes).toBe(30)
  })
})

describe('kind discriminators', () => {
  it('isCatalogService narrows a service and rejects a product', () => {
    expect(isCatalogService(buildServiceItem())).toBe(true)
    expect(isCatalogService(buildProductItem())).toBe(false)
  })

  it('isCatalogProduct narrows a product and rejects a service', () => {
    expect(isCatalogProduct(buildProductItem())).toBe(true)
    expect(isCatalogProduct(buildServiceItem())).toBe(false)
  })
})

describe('normalizeCatalogItemKind', () => {
  it("returns 'product' only for the literal 'product'", () => {
    expect(normalizeCatalogItemKind('product')).toBe('product')
  })

  it("defaults to 'service' for the literal, undefined, null and malformed input", () => {
    expect(normalizeCatalogItemKind('service')).toBe('service')
    expect(normalizeCatalogItemKind(undefined)).toBe('service')
    expect(normalizeCatalogItemKind(null)).toBe('service')
    expect(normalizeCatalogItemKind('garbage')).toBe('service')
    expect(normalizeCatalogItemKind(42)).toBe('service')
  })
})
