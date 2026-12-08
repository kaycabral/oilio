import { describe, expect, it } from 'vitest'

import { CatalogPlanEntry, defaultBranch, importEverything, ReviewChoices } from './catalog-review'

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

describe('importEverything', () => {
  it('brings every item in as new, whatever the org already has', () => {
    const choices = importEverything([
      { entity: 'category', externalId: '9', name: 'Cabelo', notes: [] },
      service('Corte'),
      product(),
    ])
    expect(choices).toEqual([
      { entity: 'category', externalId: '9', action: 'create' },
      { entity: 'service', externalId: '20', action: 'create' },
      { entity: 'product', externalId: '30', action: 'create' },
    ])
    expect(ReviewChoices.safeParse(choices).success).toBe(true)
  })

  it('accepts no other action from the client', () => {
    const linked = [{ entity: 'service', externalId: '20', action: 'link', localId: 'x' }]
    const skipped = [{ entity: 'service', externalId: '20', action: 'skip' }]
    expect(ReviewChoices.safeParse(linked).success).toBe(false)
    expect(ReviewChoices.safeParse(skipped).success).toBe(false)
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
