import { describe, expect, it } from 'vitest'
import { checkoutChangeCents, checkoutPayment } from './checkout-payment'

const base = { totalCents: 3000, method: null, split: null, received: '', note: '' }

describe('checkoutPayment', () => {
  it('needs a method', () => {
    expect(checkoutPayment(base)).toBeNull()
  })

  it('takes one method, keeping the cash received only for cash', () => {
    expect(checkoutPayment({ ...base, method: 'cash', received: '50,00', note: ' Obra ' })).toEqual(
      {
        method: 'cash',
        payments: undefined,
        cashReceivedCents: 5000,
        invoiceNote: 'Obra',
      },
    )
    expect(checkoutPayment({ ...base, method: 'pix', received: '50,00' })?.cashReceivedCents).toBe(
      null,
    )
    expect(checkoutPayment({ ...base, method: 'cash', received: '10,00' })).toBeNull()
  })

  it('takes a split that covers the total', () => {
    const split = [
      { method: 'pix' as const, amount: '20,00' },
      { method: 'cash' as const, amount: '10,00' },
    ]
    const payment = checkoutPayment({ ...base, split, received: '50,00' })
    expect(payment).toEqual({
      method: 'pix',
      payments: [
        { method: 'pix', amountCents: 2000 },
        { method: 'cash', amountCents: 1000 },
      ],
      cashReceivedCents: 5000,
      invoiceNote: null,
    })
    expect(payment && checkoutChangeCents(payment, 3000)).toBe(4000)
    expect(checkoutPayment({ ...base, split: [{ method: 'pix', amount: '20,00' }] })).toBeNull()
    expect(checkoutPayment({ ...base, split: [] })).toBeNull()
  })

  it('treats a one-row split as a single method', () => {
    const payment = checkoutPayment({ ...base, split: [{ method: 'pix', amount: '30,00' }] })
    expect(payment).toEqual({
      method: 'pix',
      payments: undefined,
      cashReceivedCents: null,
      invoiceNote: null,
    })
  })
})

describe('checkoutChangeCents', () => {
  it('gives the change of a single cash payment and nothing without cash', () => {
    const cash = {
      method: 'cash' as const,
      payments: undefined,
      cashReceivedCents: 5000,
      invoiceNote: null,
    }
    expect(checkoutChangeCents(cash, 3000)).toBe(2000)
    expect(checkoutChangeCents({ ...cash, cashReceivedCents: null }, 3000)).toBe(0)
  })
})
