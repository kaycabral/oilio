import { describe, expect, it } from 'vitest'

import {
  CatalogPlanEntry,
  countChoices,
  defaultBranch,
  type ExistingCatalog,
  suggestAction,
  suggestChoices,
} from './catalog-review'

const service = (name: string, externalId = '20'): CatalogPlanEntry => ({
  entity: 'service',
  externalId,
  name,
  notes: [],
  categoryExternalId: null,
  priceCents: 4000,
  active: true,
  publicVisible: true,
  durationMinutes: 30,
})

const product = (overrides: Partial<Extract<CatalogPlanEntry, { entity: 'product' }>> = {}) =>
  ({
    entity: 'product',
    externalId: '30',
    name: 'Pomada Modeladora',
    notes: [],
    categoryExternalId: null,
    priceCents: 3000,
    active: true,
    publicVisible: false,
    sku: null,
    gtin14: null,
    stockByBranch: {},
    ...overrides,
  }) satisfies CatalogPlanEntry

const empty: ExistingCatalog = { categories: [], items: [], links: {} }

const inUse: ExistingCatalog = {
  categories: [{ id: 'cat-1', name: 'Cabelo' }],
  items: [
    { id: 'svc-1', kind: 'service', name: 'Corte  Cabelo', sku: null, gtin14: null },
    { id: 'svc-2', kind: 'service', name: 'Barba', sku: null, gtin14: null },
    { id: 'prd-1', kind: 'product', name: 'Pomada', sku: 'POM', gtin14: '07891234567895' },
    { id: 'prd-2', kind: 'product', name: 'Shampoo', sku: 'SHA', gtin14: null },
  ],
  links: { 'service:99': 'svc-2' },
}

describe('suggestAction', () => {
  it('creates everything into an empty catalog', () => {
    expect(suggestAction(service('Corte'), empty)).toEqual({ action: 'create' })
    expect(
      suggestAction({ entity: 'category', externalId: '1', name: 'Cabelo', notes: [] }, empty),
    ).toEqual({ action: 'create' })
  })

  it('links by name ignoring accents, case and spacing', () => {
    expect(suggestAction(service('corte cabelo'), inUse)).toEqual({
      action: 'link',
      localId: 'svc-1',
    })
    expect(
      suggestAction({ entity: 'category', externalId: '1', name: 'CABELO', notes: [] }, inUse),
    ).toEqual({ action: 'link', localId: 'cat-1' })
  })

  it('follows the link of an earlier import first', () => {
    expect(suggestAction(service('Outro nome', '99'), inUse)).toEqual({
      action: 'link',
      localId: 'svc-2',
    })
  })

  it('ignores an earlier link whose item is gone', () => {
    const gone = { ...inUse, links: { 'service:99': 'deleted' } }
    expect(suggestAction(service('Hidratação', '99'), gone)).toEqual({ action: 'skip' })
  })

  it('matches a product by barcode, then by code, before the name', () => {
    expect(suggestAction(product({ gtin14: '07891234567895', name: 'X' }), inUse)).toEqual({
      action: 'link',
      localId: 'prd-1',
    })
    expect(suggestAction(product({ sku: 'SHA', name: 'Y' }), inUse)).toEqual({
      action: 'link',
      localId: 'prd-2',
    })
  })

  it('leaves out what has no match in a catalog already in use', () => {
    expect(suggestAction(service('Hidratação'), inUse)).toEqual({ action: 'skip' })
    expect(suggestAction(product({ name: 'Cera' }), inUse)).toEqual({ action: 'skip' })
  })

  it('never links across kinds', () => {
    const onlyServices: ExistingCatalog = {
      ...empty,
      items: [{ id: 'svc-9', kind: 'service', name: 'Pomada Modeladora', sku: null, gtin14: null }],
    }
    expect(suggestAction(product(), onlyServices)).toEqual({ action: 'create' })
  })
})

describe('suggestChoices and countChoices', () => {
  it('carries entity and id with each suggestion and counts them', () => {
    const choices = suggestChoices([service('Barba', '21'), service('Hidratação', '22')], inUse)
    expect(choices).toEqual([
      { entity: 'service', externalId: '21', action: 'link', localId: 'svc-2' },
      { entity: 'service', externalId: '22', action: 'skip' },
    ])
    expect(countChoices(choices)).toEqual({ create: 0, link: 1, skip: 1 })
  })
})

describe('defaultBranch', () => {
  it('picks the only branch and waits for the owner when there are several', () => {
    expect(defaultBranch([{ id: 'b1', name: 'Centro' }])).toBe('b1')
    expect(
      defaultBranch([
        { id: 'b1', name: 'Centro' },
        { id: 'b2', name: 'Sul' },
      ]),
    ).toBeNull()
    expect(defaultBranch([])).toBeNull()
  })
})

describe('CatalogPlanEntry', () => {
  it('fills notes when the worker sends none', () => {
    const parsed = CatalogPlanEntry.parse({ entity: 'category', externalId: '1', name: 'Cabelo' })
    expect(parsed.notes).toEqual([])
  })
})
