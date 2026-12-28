import { describe, expect, it } from 'vitest'
import {
  cashPartCents,
  cashSuggestionsCents,
  changeDueCents,
  fitPayments,
  nextPaymentRow,
  normalizeInvoiceNote,
  parseClosePaymentFields,
  parsePaymentsField,
  paymentProblem,
  remainingCents,
  rowsToPayments,
  splitChangeCents,
} from './sale-payment'

describe('parsePaymentsField', () => {
  it('reads a valid split and rejects anything else', () => {
    expect(parsePaymentsField('[{"method":"pix","amountCents":500}]')).toEqual([
      { method: 'pix', amountCents: 500 },
    ])
    expect(parsePaymentsField('')).toBeNull()
    expect(parsePaymentsField('{')).toBeNull()
    expect(parsePaymentsField('[]')).toBeNull()
    expect(parsePaymentsField('[{"method":"boleto","amountCents":500}]')).toBeNull()
    expect(parsePaymentsField('[{"method":"pix","amountCents":1.5}]')).toBeNull()
  })
})

describe('split payments', () => {
  const split = [
    { method: 'pix' as const, amountCents: 2000 },
    { method: 'cash' as const, amountCents: 1000 },
  ]

  it('sums the cash part and what is still missing', () => {
    expect(cashPartCents(split)).toBe(1000)
    expect(remainingCents(3500, split)).toBe(500)
    expect(remainingCents(2500, split)).toBe(-500)
  })

  it('gives change only on the cash part', () => {
    expect(splitChangeCents(split, 5000)).toBe(4000)
    expect(splitChangeCents(split, 500)).toBeNull()
    expect(splitChangeCents(split, null)).toBeNull()
    expect(splitChangeCents([{ method: 'pix', amountCents: 10 }], 100)).toBeNull()
  })

  it('explains what is wrong with a split', () => {
    expect(paymentProblem(3000, [], null)).toBe('empty')
    expect(paymentProblem(0, [], null)).toBeNull()
    expect(paymentProblem(3500, split, null)).toBe('short')
    expect(paymentProblem(2500, split, null)).toBe('over')
    expect(paymentProblem(3000, split, null)).toBeNull()
    expect(paymentProblem(3000, split, 900)).toBe('cash_received_short')
    expect(paymentProblem(3000, split, 1000)).toBeNull()
    expect(paymentProblem(10, [{ method: 'pix', amountCents: 10 }], 20)).toBe(
      'cash_received_without_cash',
    )
  })
})

describe('normalizeInvoiceNote', () => {
  it('trims, collapses spaces and caps the note', () => {
    expect(normalizeInvoiceNote('  Entregar   na obra ')).toBe('Entregar na obra')
    expect(normalizeInvoiceNote('   ')).toBeNull()
    expect(normalizeInvoiceNote('x'.repeat(600))).toHaveLength(500)
  })
})

describe('fitPayments', () => {
  const split = [
    { method: 'pix' as const, amountCents: 2000 },
    { method: 'cash' as const, amountCents: 1000 },
  ]

  it('keeps a split that already matches', () => {
    expect(fitPayments(split, 3000)).toEqual(split)
  })

  it('takes a lower total off the last payments', () => {
    expect(fitPayments(split, 2900)).toEqual([
      { method: 'pix', amountCents: 2000 },
      { method: 'cash', amountCents: 900 },
    ])
    expect(fitPayments(split, 1500)).toEqual([{ method: 'pix', amountCents: 1500 }])
  })

  it('refuses a higher total', () => {
    expect(fitPayments(split, 3100)).toBeNull()
  })
})

describe('payment rows', () => {
  it('turns typed rows into payments, merging methods and dropping blanks', () => {
    expect(
      rowsToPayments([
        { method: 'pix', amount: '10,00' },
        { method: 'cash', amount: '' },
        { method: 'pix', amount: '5,50' },
      ]),
    ).toEqual([{ method: 'pix', amountCents: 1550 }])
  })

  it('suggests the next unused method with what is still missing', () => {
    const next = nextPaymentRow(3000, [{ method: 'cash', amount: '10,00' }])
    expect(next.method).toBe('credit_card')
    expect(rowsToPayments([next])).toEqual([{ method: 'credit_card', amountCents: 2000 }])
    expect(nextPaymentRow(1000, [{ method: 'cash', amount: '10,00' }]).amount).toBe('')
    const all = (['cash', 'credit_card', 'debit_card', 'pix'] as const).map((method) => ({
      method,
      amount: '',
    }))
    expect(nextPaymentRow(1000, all).method).toBe('cash')
  })
})

describe('parseClosePaymentFields', () => {
  const read = (values: Record<string, string>) => (key: string) => values[key] ?? ''

  it('reads a single method, cash received and note', () => {
    expect(
      parseClosePaymentFields(
        read({ paymentMethod: 'cash', cashReceivedCents: '5000', invoiceNote: ' obra ' }),
      ),
    ).toEqual({
      ok: true,
      payments: null,
      method: 'cash',
      cashReceivedCents: 5000,
      invoiceNote: 'obra',
      expectedTotalCents: null,
    })
    expect(parseClosePaymentFields(read({}))).toMatchObject({ ok: true, method: null })
  })

  it('reads the total shown on screen and refuses anything that is not cents', () => {
    expect(parseClosePaymentFields(read({ expectedTotalCents: '4990' }))).toMatchObject({
      ok: true,
      expectedTotalCents: 4990,
    })
    for (const raw of ['49.9', '-1', 'abc']) {
      expect(parseClosePaymentFields(read({ expectedTotalCents: raw }))).toEqual({
        ok: false,
        error: 'Total da venda inválido',
      })
    }
  })

  it('takes the main method from a split', () => {
    expect(
      parseClosePaymentFields(
        read({ paymentMethod: 'cash', payments: '[{"method":"pix","amountCents":10}]' }),
      ),
    ).toMatchObject({ ok: true, method: 'pix', payments: [{ method: 'pix', amountCents: 10 }] })
  })

  it('refuses a malformed split or amount received', () => {
    expect(parseClosePaymentFields(read({ payments: 'nope' }))).toEqual({
      ok: false,
      error: 'Forma de pagamento inválida',
    })
    expect(parseClosePaymentFields(read({ cashReceivedCents: '1.5' }))).toEqual({
      ok: false,
      error: 'Valor recebido inválido',
    })
  })
})

describe('cash', () => {
  it('computes the change only once the amount covers the total', () => {
    expect(changeDueCents(1250, 2000)).toBe(750)
    expect(changeDueCents(1250, 1250)).toBe(0)
    expect(changeDueCents(1250, 1000)).toBeNull()
    expect(changeDueCents(1250, null)).toBeNull()
  })

  it('suggests the exact amount and the next round notes', () => {
    expect(cashSuggestionsCents(1250)).toEqual([1250, 1500, 2000, 5000])
    expect(cashSuggestionsCents(2000)).toEqual([2000, 5000, 10_000, 20_000])
    expect(cashSuggestionsCents(18_730)).toEqual([18_730, 19_000, 20_000])
    expect(cashSuggestionsCents(0)).toEqual([])
  })
})
