import { describe, expect, it } from 'vitest'

import { matchesSearch, searchWords } from '../utils/search'
import { type CatalogProductItem, catalogSearchFields } from './catalog-item'

const product: CatalogProductItem = {
  id: 'p1',
  orgId: 'o1',
  kind: 'product',
  code: '000744',
  name: 'Lona Preta Fina',
  categoryId: null,
  priceCents: 500,
  commission: null,
  unitId: 'u1',
  publicVisible: false,
  priceVisibility: 'visible',
  active: true,
  archivedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  sku: 'LONA-F',
  unitStock: {},
  gtin14: '07891234567895',
}

describe('catalogSearchFields', () => {
  it('finds a product by its Oilio item code', () => {
    expect(matchesSearch(searchWords('000744'), catalogSearchFields(product))).toBe(true)
    expect(matchesSearch(searchWords('000745'), catalogSearchFields(product))).toBe(false)
  })

  it('still finds a product by name, SKU and barcode', () => {
    const fields = catalogSearchFields(product)
    expect(matchesSearch(searchWords('lona fina'), fields)).toBe(true)
    expect(matchesSearch(searchWords('lona-f'), fields)).toBe(true)
    expect(matchesSearch(searchWords('7891234567895'), fields)).toBe(true)
  })
})
