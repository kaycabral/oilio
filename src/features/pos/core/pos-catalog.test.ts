import { describe, expect, it } from 'vitest'
import type { PosProduct } from './cart'
import {
  applyCatalogChanges,
  FULL_SYNC_EVERY_MS,
  sinceFor,
  type CatalogChange,
} from './pos-catalog'

const product = (id: string, priceCents = 100): PosProduct => ({
  id,
  name: `Item ${id}`,
  priceCents,
  measureUnit: 'un',
  sku: null,
  gtin14: null,
})
const change = (id: string, sellable = true, priceCents = 100): CatalogChange => ({
  ...product(id, priceCents),
  sellable,
})

describe('checkout catalog on the device', () => {
  it('asks for everything the first time and every 12 hours', () => {
    const now = new Date('2026-12-12T12:00:00.000Z')
    expect(sinceFor(null, now)).toBeNull()
    const fresh = {
      products: [],
      syncedAt: '2026-12-12T11:00:00.000Z',
      fullAt: '2026-12-12T10:00:00.000Z',
    }
    expect(sinceFor(fresh, now)).toBe('2026-12-12T11:00:00.000Z')
    const old = { ...fresh, fullAt: new Date(now.getTime() - FULL_SYNC_EVERY_MS - 1).toISOString() }
    expect(sinceFor(old, now)).toBeNull()
  })

  it('replaces everything on a full load', () => {
    const stored = { products: [product('gone')], syncedAt: 'a', fullAt: 'a' }
    const next = applyCatalogChanges(stored, [change('p1')], { since: null, syncedAt: 'b' })
    expect(next).toEqual({ products: [product('p1')], syncedAt: 'b', fullAt: 'b' })
  })

  it('merges changes: updates, additions and items no longer sold', () => {
    const stored = { products: [product('p1'), product('p2')], syncedAt: 'a', fullAt: 'f' }
    const next = applyCatalogChanges(
      stored,
      [change('p1', true, 250), change('p2', false), change('p3')],
      { since: 'a', syncedAt: 'b' },
    )
    expect(next.products).toEqual([product('p1', 250), product('p3')])
    expect(next.fullAt).toBe('f')
    expect(next.syncedAt).toBe('b')
  })
})
