import { describe, expect, it } from 'vitest'

import { CatalogItem } from './catalog-item'

const product = {
  id: 'p',
  orgId: 'o',
  name: 'Cimento',
  categoryId: null,
  priceCents: 100,
  commission: null,
  unitId: 'u',
  publicVisible: false,
  priceVisibility: 'visible',
  active: true,
  archivedAt: null,
  createdAt: '2026-12-24T00:00:00Z',
  updatedAt: '2026-12-24T00:00:00Z',
  kind: 'product',
  sku: null,
  ncm: '25232910',
  unitStock: {},
  gtin14: null,
}

describe('CatalogItem ICMS-ST invariant', () => {
  it('refuses an ST product without CEST', () => {
    const parsed = CatalogItem.safeParse({
      ...product,
      cest: null,
      fiscal: { icms: { code: '500' } },
    })
    expect(parsed.success).toBe(false)
  })

  it('accepts an ST product with CEST and a product off ST without one', () => {
    expect(
      CatalogItem.safeParse({ ...product, cest: '0500100', fiscal: { icms: { code: '500' } } })
        .success,
    ).toBe(true)
    expect(
      CatalogItem.safeParse({ ...product, cest: null, fiscal: { icms: { code: '102' } } }).success,
    ).toBe(true)
  })
})
