import type { CatalogProductItem, CatalogServiceItem } from '@/domain'
import { describe, expect, it } from 'vitest'

import { catalogEntries, customerEntries, searchEntries } from './search-index'

function plain(text: string | undefined): string | undefined {
  return text?.replace(/\s/g, ' ')
}

function service(over: Partial<CatalogServiceItem> = {}): CatalogServiceItem {
  return {
    id: 'svc-1',
    orgId: 't1',
    name: 'Corte',
    categoryId: null,
    priceCents: 8000,
    commission: null,
    unitIds: ['u1'],
    unitOverrides: null,
    publicVisible: true,
    priceVisibility: 'visible',
    active: true,
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    kind: 'service',
    durationMinutes: 30,
    requiredResources: [],
    ...over,
  }
}

function product(over: Partial<CatalogProductItem> = {}): CatalogProductItem {
  const { durationMinutes: _d, requiredResources: _r, kind: _k, ...base } = service()
  return {
    ...base,
    id: 'prod-1',
    name: 'Areia média',
    priceCents: 18000,
    kind: 'product',
    sku: 'ARE-01',
    unitStock: { u1: 7.5 },
    measureUnit: 'm3',
    gtin14: '07891234567890',
    ...over,
  }
}

describe('catalogEntries', () => {
  it('shows the unit price per measure unit and the stock', () => {
    const [entry] = catalogEntries([product()], 'u1', true)
    expect(plain(entry?.detail)).toBe('R$ 180,00/m³ · Estoque 7,5 m³')
    expect(entry?.href).toBe('/catalog?edit=prod-1')
  })

  it('keeps a product sold by unit without a unit suffix', () => {
    const [entry] = catalogEntries(
      [product({ measureUnit: undefined, unitStock: { u1: 3 } })],
      'u1',
      true,
    )
    expect(plain(entry?.detail)).toBe('R$ 180,00 · Estoque 3')
  })

  it('labels services and uses the unit price override', () => {
    const [entry] = catalogEntries(
      [service({ unitOverrides: { u1: { priceCents: 9000 } } })],
      'u1',
      true,
    )
    expect(plain(entry?.detail)).toBe('Serviço · R$ 90,00')
  })

  it('shows inactive and unpriced items to a catalog manager only', () => {
    const items = [
      product({
        id: 'x',
        active: false,
        priceCents: 0,
        measureUnit: undefined,
        unitStock: { u1: 2 },
      }),
    ]
    expect(plain(catalogEntries(items, 'u1', true)[0]?.detail)).toBe(
      'Inativo · Sem preço · Estoque 2',
    )
    expect(catalogEntries(items, 'u1', false)).toEqual([])
  })

  it('drops inactive, archived and other-unit items and sorts by name', () => {
    const entries = catalogEntries(
      [
        product({ id: 'b', name: 'Brita' }),
        product({ id: 'a', name: 'Areia' }),
        product({ id: 'x', active: false }),
        product({ id: 'y', archivedAt: '2026-02-01T00:00:00.000Z' }),
        product({ id: 'z', unitIds: ['u2'] }),
      ],
      'u1',
      false,
    )
    expect(entries.map((e) => e.id)).toEqual(['a', 'b'])
  })

  it('keeps every unit when there is no active unit', () => {
    expect(catalogEntries([product({ unitIds: ['u2'] })], null, true)).toHaveLength(1)
  })

  it('makes the entry read-only for a member who does not manage the catalog', () => {
    expect(catalogEntries([product()], 'u1', false)[0]?.href).toBeNull()
  })
})

describe('customerEntries', () => {
  it('links to the customer list filtered by name', () => {
    const [entry] = customerEntries([{ id: 'c1', name: 'José Pereira', mobile: '(11) 99999-0000' }])
    expect(entry).toMatchObject({
      kind: 'customer',
      title: 'José Pereira',
      detail: '(11) 99999-0000',
      href: '/customers?q=Jos%C3%A9%20Pereira',
    })
  })
})

describe('searchEntries', () => {
  const entries = [
    ...catalogEntries(
      [product(), product({ id: 'p2', name: 'Tijolo cerâmico', sku: null, gtin14: null })],
      'u1',
      true,
    ),
    ...customerEntries([{ id: 'c1', name: 'Areia Transportes', mobile: '(11) 98888-7777' }]),
  ]

  it('returns nothing for an empty query', () => {
    expect(searchEntries(entries, '  ')).toEqual({ item: [], customer: [] })
  })

  it('finds by name without accents, by code and by barcode', () => {
    expect(searchEntries(entries, 'ceramico').item.map((e) => e.id)).toEqual(['p2'])
    expect(searchEntries(entries, 'are-01').item.map((e) => e.id)).toEqual(['prod-1'])
    expect(searchEntries(entries, '7891234567890').item.map((e) => e.id)).toEqual(['prod-1'])
  })

  it('groups by kind and caps each group', () => {
    const found = searchEntries(entries, 'areia', 1)
    expect(found.item.map((e) => e.id)).toEqual(['prod-1'])
    expect(found.customer.map((e) => e.id)).toEqual(['c1'])
    expect(searchEntries(entries, '98888').customer).toHaveLength(1)
  })
})
