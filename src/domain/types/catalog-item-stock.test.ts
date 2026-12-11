import { describe, expect, it } from 'vitest'

import { type CatalogProductItem, stockAt, withStockAt } from './catalog-item'

const product = (unitStock: Record<string, number>): CatalogProductItem => ({
  id: 'p1',
  orgId: 'o1',
  kind: 'product',
  name: 'Pomada',
  categoryId: null,
  priceCents: 3000,
  commission: null,
  unitId: 'u1',
  publicVisible: false,
  priceVisibility: 'visible',
  active: true,
  archivedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  sku: null,
  unitStock,
  gtin14: null,
})

describe('stockAt', () => {
  it('reads the count of one unit, zero when the unit never counted', () => {
    expect(stockAt(product({ u1: 4, u2: 7 }), 'u2')).toBe(7)
    expect(stockAt(product({ u1: 4 }), 'u2')).toBe(0)
  })

  it('sums every unit for the network view, negatives included', () => {
    expect(stockAt(product({ u1: 4, u2: -1 }), null)).toBe(3)
    expect(stockAt(product({}), null)).toBe(0)
  })
})

describe('withStockAt', () => {
  it('sets one unit and keeps the others untouched', () => {
    const before = { u1: 4, u2: 7 }
    expect(withStockAt(before, 'u1', -2)).toEqual({ u1: -2, u2: 7 })
    expect(before).toEqual({ u1: 4, u2: 7 })
  })
})
