import { describe, expect, it } from 'vitest'
import { shortageText, stockShortages } from './stock-shortage'

describe('stockShortages', () => {
  it('flags products the sale takes below zero, adding up repeated lines', () => {
    const shortages = stockShortages(
      [
        { productId: 'a', name: 'Prego', measureUnit: 'kg', quantity: 1.25 },
        { productId: 'a', name: 'Prego', measureUnit: 'kg', quantity: 1 },
        { productId: 'b', name: 'Tijolo', measureUnit: 'mil', quantity: 0.5 },
        { productId: 'c', name: 'Areia', measureUnit: 'm3', quantity: 9 },
      ],
      { a: 2, b: 1 },
    )
    expect(shortages).toEqual([
      { productId: 'a', name: 'Prego', measureUnit: 'kg', available: 2, wanted: 2.25 },
    ])
  })

  it('describes the shortage, never showing negative stock', () => {
    expect(
      shortageText({ productId: 'a', name: 'Cola', measureUnit: 'un', available: -2, wanted: 3 }),
    ).toBe('Cola: 0 em estoque, vendendo 3')
  })
})
