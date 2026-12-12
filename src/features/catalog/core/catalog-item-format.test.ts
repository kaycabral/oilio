import { describe, expect, it } from 'vitest'
import { commissionKindFor, formatCents, formatCommissionInput } from './catalog-item-format'

describe('formatCents', () => {
  it('formats cents as pt-BR decimal with a comma', () => {
    expect(formatCents(123456)).toBe('1.234,56')
    expect(formatCents(8000)).toBe('80,00')
    expect(formatCents(0)).toBe('0,00')
  })

  it('returns empty for undefined (blank inherits the default)', () => {
    expect(formatCents(undefined)).toBe('')
  })
})

describe('formatCommissionInput', () => {
  it('shows fixed commission in reais (cents/100)', () => {
    expect(formatCommissionInput({ kind: 'fixed', value: 1500 })).toBe('15,00')
  })

  it('shows percentage commission as the raw percent', () => {
    expect(formatCommissionInput({ kind: 'percentage', value: 10 })).toBe('10')
  })

  it('returns empty for null/undefined', () => {
    expect(formatCommissionInput(null)).toBe('')
    expect(formatCommissionInput(undefined)).toBe('')
  })
})

describe('commissionKindFor', () => {
  it('maps a rule to its kind, null/undefined to "none"', () => {
    expect(commissionKindFor({ kind: 'percentage', value: 10 })).toBe('percentage')
    expect(commissionKindFor({ kind: 'fixed', value: 1500 })).toBe('fixed')
    expect(commissionKindFor(null)).toBe('none')
    expect(commissionKindFor(undefined)).toBe('none')
  })
})
