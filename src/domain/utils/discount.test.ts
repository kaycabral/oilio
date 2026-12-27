import { describe, expect, it } from 'vitest'

import { formatPercent, parsePercentInput, percentDiscountCents } from './discount'

describe('parsePercentInput', () => {
  it('reads whole and decimal percentages with comma or dot', () => {
    expect(parsePercentInput('10')).toBe(10)
    expect(parsePercentInput(' 7,5 ')).toBe(7.5)
    expect(parsePercentInput('7.25')).toBe(7.25)
    expect(parsePercentInput('100')).toBe(100)
  })

  it('keeps two decimals', () => {
    expect(parsePercentInput('3,333')).toBe(3.33)
  })

  it('rejects empty, zero, above 100 and non-numbers', () => {
    expect(parsePercentInput('')).toBeNull()
    expect(parsePercentInput('0')).toBeNull()
    expect(parsePercentInput('100,01')).toBeNull()
    expect(parsePercentInput('-5')).toBeNull()
    expect(parsePercentInput('10%')).toBeNull()
    expect(parsePercentInput('abc')).toBeNull()
  })
})

describe('percentDiscountCents', () => {
  it('applies the percentage to the subtotal, rounded to the cent', () => {
    expect(percentDiscountCents(45000, 10)).toBe(4500)
    expect(percentDiscountCents(999, 7.5)).toBe(75)
    expect(percentDiscountCents(6000, 100)).toBe(6000)
  })

  it('rounds an exact half cent up, whatever the floating-point product', () => {
    expect(percentDiscountCents(250, 64.6)).toBe(162)
    expect(percentDiscountCents(375, 9.2)).toBe(35)
  })
})

describe('formatPercent', () => {
  it('formats in pt-BR', () => {
    expect(formatPercent(7.5)).toBe('7,5')
    expect(formatPercent(10)).toBe('10')
  })
})
