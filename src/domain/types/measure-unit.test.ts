import { describe, expect, it } from 'vitest'

import {
  MAX_ITEM_QUANTITY,
  MEASURE_UNITS,
  MEASURE_UNIT_NAME,
  MEASURE_UNIT_SYMBOL,
  allowsFraction,
  formatQuantity,
  formatQuantityWithUnit,
  measureUnitOf,
  normalizeItemQuantity,
  parseQuantityInput,
  roundQuantity,
} from './measure-unit'

describe('measureUnitOf', () => {
  it('defaults to un when the item has no unit', () => {
    expect(measureUnitOf({})).toBe('un')
    expect(measureUnitOf({ measureUnit: 'm3' })).toBe('m3')
  })
})

describe('allowsFraction', () => {
  it('allows fractions only for continuous units', () => {
    expect(MEASURE_UNITS.filter(allowsFraction)).toEqual(['kg', 'l', 'm', 'm2', 'm3', 'mil'])
  })
})

describe('labels', () => {
  it('has a symbol and a name for every unit', () => {
    for (const unit of MEASURE_UNITS) {
      expect(MEASURE_UNIT_SYMBOL[unit].length).toBeGreaterThan(0)
      expect(MEASURE_UNIT_NAME[unit].length).toBeGreaterThan(0)
    }
    expect(MEASURE_UNIT_SYMBOL.m3).toBe('m³')
    expect(MEASURE_UNIT_SYMBOL.mil).toBe('milheiro')
  })
})

describe('roundQuantity', () => {
  it('rounds to three decimals', () => {
    expect(roundQuantity(2.12345)).toBe(2.123)
    expect(roundQuantity(2.1235)).toBe(2.124)
    expect(roundQuantity(3)).toBe(3)
  })
})

describe('normalizeItemQuantity', () => {
  it('locks services to 1', () => {
    expect(normalizeItemQuantity(1, 'un', true)).toBe(1)
    expect(normalizeItemQuantity(2, 'un', true)).toBeNull()
  })

  it('accepts whole quantities up to the cap for whole units', () => {
    expect(normalizeItemQuantity(1500, 'un', false)).toBe(1500)
    expect(normalizeItemQuantity(MAX_ITEM_QUANTITY, 'sc', false)).toBe(MAX_ITEM_QUANTITY)
    expect(normalizeItemQuantity(MAX_ITEM_QUANTITY + 1, 'un', false)).toBeNull()
    expect(normalizeItemQuantity(1.5, 'un', false)).toBeNull()
  })

  it('accepts up to three decimals for fractional units', () => {
    expect(normalizeItemQuantity(2.5, 'm3', false)).toBe(2.5)
    expect(normalizeItemQuantity(0.1234, 'kg', false)).toBe(0.123)
  })

  it('rejects non-positive and non-finite quantities', () => {
    expect(normalizeItemQuantity(0, 'kg', false)).toBeNull()
    expect(normalizeItemQuantity(0.0004, 'kg', false)).toBeNull()
    expect(normalizeItemQuantity(-1, 'un', false)).toBeNull()
    expect(normalizeItemQuantity(Number.NaN, 'un', false)).toBeNull()
    expect(normalizeItemQuantity(Number.POSITIVE_INFINITY, 'un', false)).toBeNull()
  })
})

describe('formatQuantity', () => {
  it('formats in pt-BR without grouping', () => {
    expect(formatQuantity(2.5)).toBe('2,5')
    expect(formatQuantity(1500)).toBe('1500')
    expect(formatQuantity(0.1234)).toBe('0,123')
  })

  it('omits the default unit and appends others', () => {
    expect(formatQuantityWithUnit(3, 'un')).toBe('3')
    expect(formatQuantityWithUnit(2.5, 'm3')).toBe('2,5 m³')
  })
})

describe('parseQuantityInput', () => {
  it('reads comma decimals with dot thousands', () => {
    expect(parseQuantityInput('2,5')).toBe(2.5)
    expect(parseQuantityInput('1.500,25')).toBe(1500.25)
  })

  it('reads a plain dot decimal when there is no comma', () => {
    expect(parseQuantityInput('2.5')).toBe(2.5)
    expect(parseQuantityInput(' 12 ')).toBe(12)
  })

  it('returns null for empty or invalid input', () => {
    expect(parseQuantityInput('')).toBeNull()
    expect(parseQuantityInput('abc')).toBeNull()
  })
})
