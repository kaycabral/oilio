import type { CatalogProductItem, CatalogServiceItem } from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  CATALOG_STATUS_FILTERS,
  CATALOG_STATUS_LABELS,
  matchesStatus,
  normalizeStatusFilter,
} from './catalog-status'

const base = {
  id: 'i',
  orgId: 'o',
  categoryId: null,
  commission: null,
  unitId: 'u1',
  publicVisible: false,
  priceVisibility: 'visible' as const,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
}

function product(overrides: Partial<CatalogProductItem> = {}): CatalogProductItem {
  return {
    ...base,
    kind: 'product',
    name: 'Cimento 50kg',
    priceCents: 3990,
    active: true,
    sku: null,
    unitStock: { u1: 3 },
    gtin14: '07891234567895',
    ...overrides,
  }
}

const service: CatalogServiceItem = {
  ...base,
  kind: 'service',
  name: 'Corte',
  priceCents: 0,
  active: false,
  durationMinutes: 30,
  requiredResources: [],
}

describe('normalizeStatusFilter', () => {
  it('aceita só as situações conhecidas', () => {
    for (const status of CATALOG_STATUS_FILTERS) expect(normalizeStatusFilter(status)).toBe(status)
    expect(normalizeStatusFilter(undefined)).toBe('all')
    expect(normalizeStatusFilter('xxx')).toBe('all')
  })

  it('tem rótulo para cada situação', () => {
    expect(Object.keys(CATALOG_STATUS_LABELS).sort()).toEqual([...CATALOG_STATUS_FILTERS].sort())
  })
})

describe('matchesStatus', () => {
  it('all deixa tudo passar', () => {
    expect(matchesStatus(service, 'all')).toBe(true)
  })

  it('separa ativos, inativos e sem preço', () => {
    expect(matchesStatus(product(), 'active')).toBe(true)
    expect(matchesStatus(service, 'active')).toBe(false)
    expect(matchesStatus(service, 'inactive')).toBe(true)
    expect(matchesStatus(service, 'unpriced')).toBe(true)
    expect(matchesStatus(product(), 'unpriced')).toBe(false)
  })

  it('sem nome é o produto bipado com o nome provisório', () => {
    expect(matchesStatus(product({ name: 'Produto 7891234567895' }), 'unnamed')).toBe(true)
    expect(matchesStatus(product(), 'unnamed')).toBe(false)
    expect(matchesStatus(product({ gtin14: null }), 'unnamed')).toBe(false)
    expect(matchesStatus(service, 'unnamed')).toBe(false)
  })

  it('estoque e código de barras só valem para produto', () => {
    expect(matchesStatus(product({ unitStock: {} }), 'out-of-stock')).toBe(true)
    expect(matchesStatus(product(), 'out-of-stock')).toBe(false)
    expect(matchesStatus(service, 'out-of-stock')).toBe(false)
    expect(matchesStatus(product({ unitStock: { u1: -2 } }), 'negative-stock')).toBe(true)
    expect(matchesStatus(product(), 'negative-stock')).toBe(false)
    expect(matchesStatus(service, 'negative-stock')).toBe(false)
    expect(matchesStatus(product({ unitStock: { u1: 0, u2: 4 } }), 'out-of-stock', 'u1')).toBe(true)
    expect(matchesStatus(product({ unitStock: { u1: 0, u2: 4 } }), 'out-of-stock')).toBe(false)
    expect(matchesStatus(product({ gtin14: null }), 'no-barcode')).toBe(true)
    expect(matchesStatus(product(), 'no-barcode')).toBe(false)
    expect(matchesStatus(service, 'no-barcode')).toBe(false)
    expect(matchesStatus(product({ ncm: null }), 'no-ncm')).toBe(true)
    expect(matchesStatus(product({ ncm: '73181500' }), 'no-ncm')).toBe(false)
    expect(matchesStatus(service, 'no-ncm')).toBe(false)
  })
})
