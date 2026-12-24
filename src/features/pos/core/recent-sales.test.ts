import { describe, expect, it } from 'vitest'
import { invoiceLabel, saleTimeLabel } from './recent-sales'

describe('saleTimeLabel', () => {
  const now = new Date('2026-12-24T18:00:00Z')

  it('shows only the hour for a sale of today in the unit time zone', () => {
    expect(saleTimeLabel('2026-12-24T17:05:00Z', 'America/Manaus', now)).toBe('13:05')
  })

  it('shows the day for an older sale', () => {
    expect(saleTimeLabel('2026-12-24T02:30:00Z', 'America/Manaus', now)).toBe('23/12 22:30')
  })
})

describe('invoiceLabel', () => {
  it('names the note status', () => {
    expect(invoiceLabel('authorized')).toBe('Nota autorizada')
    expect(invoiceLabel('contingency')).toBe('Nota em contingência')
  })

  it('says when there is no note', () => {
    expect(invoiceLabel(null)).toBe('Sem nota')
  })
})
