import { describe, expect, it } from 'vitest'
import type { OrderItem } from '../types/order'
import { withLineTotal } from './order'
import { finalPriceProblem, isPricePending, withFinalPrice } from './starting-price'

const line: OrderItem = withLineTotal({
  id: 'i1',
  kind: 'service',
  refId: 's1',
  name: 'Polimento',
  quantity: 1,
  unitPriceCents: 20000,
  startingPriceCents: 20000,
  priceConfirmed: false,
  commission: null,
  attributedUserId: 'u1',
})

const fixed: OrderItem = withLineTotal({
  id: 'i2',
  kind: 'service',
  refId: 's2',
  name: 'Corte',
  quantity: 1,
  unitPriceCents: 5000,
  commission: null,
  attributedUserId: 'u1',
})

describe('isPricePending', () => {
  it('waits on an unconfirmed starting-price line', () => {
    expect(isPricePending(line)).toBe(true)
  })

  it('stops waiting once the final value is confirmed', () => {
    expect(isPricePending({ ...line, priceConfirmed: true })).toBe(false)
  })

  it('never waits on a fixed-price line', () => {
    expect(isPricePending(fixed)).toBe(false)
  })

  it('never waits on a line covered by a plan', () => {
    expect(isPricePending({ ...line, coverage: 'subscription' })).toBe(false)
  })
})

describe('finalPriceProblem', () => {
  it('accepts the starting price and anything above it', () => {
    expect(finalPriceProblem(20000, 20000)).toBeNull()
    expect(finalPriceProblem(20000, 35000)).toBeNull()
  })

  it('refuses a value below the starting price', () => {
    expect(finalPriceProblem(20000, 19999)).toMatch(/menor/)
  })

  it('refuses a fractional or negative value', () => {
    expect(finalPriceProblem(0, -1)).toBe('Valor final inválido')
    expect(finalPriceProblem(0, 1.5)).toBe('Valor final inválido')
  })
})

describe('withFinalPrice', () => {
  it('snapshots the final value on the line and confirms it', () => {
    expect(withFinalPrice(line, 32000)).toEqual({
      ...line,
      unitPriceCents: 32000,
      totalCents: 32000,
      priceConfirmed: true,
    })
  })

  it('refuses a fixed-price line', () => {
    expect(withFinalPrice(fixed, 32000)).toBe('O preço deste item não é editável')
  })

  it('refuses a value below the starting price', () => {
    expect(typeof withFinalPrice(line, 100)).toBe('string')
  })
})
