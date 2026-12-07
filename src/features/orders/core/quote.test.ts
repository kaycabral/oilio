import { describe, expect, it } from 'vitest'

import {
  buildQuoteMessage,
  discountLine,
  formatOrderNumber,
  PublicQuote,
  publicQuoteTotals,
  quotePath,
  quoteSentLabel,
  sendDisabledReason,
} from './quote'

function plain(text: string | null): string | null {
  return text?.replace(/[\u00a0\u202f]/g, ' ') ?? null
}

const lines = [
  { name: 'Areia média', quantity: 2.5, measureUnit: 'm3' as const, unitPriceCents: 18000 },
  { name: 'Cimento CP-II', quantity: 10, measureUnit: 'un' as const, unitPriceCents: 4000 },
]

describe('quotePath / formatOrderNumber', () => {
  it('builds the short public path and the #number', () => {
    expect(quotePath('abc')).toBe('/q/abc')
    expect(formatOrderNumber(154)).toBe('#154')
    expect(formatOrderNumber(undefined)).toBeNull()
  })
})

describe('discountLine', () => {
  it('shows the percentage when there is one', () => {
    expect(plain(discountLine(4500, 10))).toBe('Desconto (10%): -R$ 45,00')
    expect(plain(discountLine(500, null))).toBe('Desconto: -R$ 5,00')
    expect(discountLine(0, 10)).toBeNull()
  })
})

describe('buildQuoteMessage', () => {
  const base = {
    storeName: 'Depósito Alfa',
    number: 154,
    lines,
    discountCents: 8500,
    discountPercent: 10,
    totalCents: 76500,
    url: 'https://oilio.com.br/q/tok',
  }

  it('greets by first name and lists lines, discount, total, link and disclaimer', () => {
    expect(plain(buildQuoteMessage({ ...base, customerName: 'José da Silva' }))).toBe(
      [
        'Olá, José!',
        'Segue o orçamento #154 da Depósito Alfa:',
        '',
        '• 2,5 m³ Areia média — R$ 450,00',
        '• 10 Cimento CP-II — R$ 400,00',
        '',
        'Desconto (10%): -R$ 85,00',
        '*Total: R$ 765,00*',
        '',
        'Ver orçamento: https://oilio.com.br/q/tok',
        'Valores sujeitos a alteração.',
      ].join('\n'),
    )
  })

  it('works without customer, number or discount', () => {
    const text = plain(
      buildQuoteMessage({
        ...base,
        customerName: '  ',
        number: undefined,
        discountCents: 0,
        discountPercent: null,
      }),
    )
    expect(text?.startsWith('Olá!\nSegue o orçamento da Depósito Alfa:')).toBe(true)
    expect(text).not.toContain('Desconto')
  })
})

describe('quoteSentLabel', () => {
  const now = new Date(2026, 11, 10, 9, 0)

  it('reads calendar days', () => {
    expect(quoteSentLabel(new Date(2026, 11, 10, 8, 0).toISOString(), now)).toBe('Enviado hoje')
    expect(quoteSentLabel(new Date(2026, 11, 9, 23, 0).toISOString(), now)).toBe('Enviado ontem')
    expect(quoteSentLabel(new Date(2026, 11, 4, 12, 0).toISOString(), now)).toBe(
      'Enviado há 6 dias',
    )
  })

  it('is null when never sent and never negative', () => {
    expect(quoteSentLabel(null, now)).toBeNull()
    expect(quoteSentLabel(new Date(2026, 11, 12).toISOString(), now)).toBe('Enviado hoje')
  })
})

describe('PublicQuote / publicQuoteTotals', () => {
  const raw = {
    storeName: 'Depósito Alfa',
    unitName: 'Matriz',
    city: 'Teresina',
    state: 'PI',
    number: 1,
    status: 'open',
    createdAt: '2026-12-10T12:00:00Z',
    sentAt: null,
    items: [
      { name: 'Areia', quantity: 2.5, measureUnit: 'm3', unitPriceCents: 18000 },
      { name: 'Prego', quantity: 1, measureUnit: 'barril', unitPriceCents: 1000 },
    ],
    discountCents: 99999999,
    discountPercent: null,
  }

  it('decodes the RPC payload, falling back to un for an unknown unit', () => {
    const quote = PublicQuote.parse(raw)
    expect(quote.items[1]?.measureUnit).toBe('un')
  })

  it('totals from the lines and never discounts below zero', () => {
    expect(publicQuoteTotals(PublicQuote.parse(raw))).toEqual({
      subtotalCents: 46000,
      discountCents: 46000,
      totalCents: 0,
    })
  })

  it('rejects a cancelled status', () => {
    expect(PublicQuote.safeParse({ ...raw, status: 'cancelled' }).success).toBe(false)
  })
})

describe('sendDisabledReason', () => {
  it('asks to save first, then to add a sale line', () => {
    expect(sendDisabledReason(true, true)).toBe('Salve a venda antes de enviar')
    expect(sendDisabledReason(false, false)).toBe('Adicione itens à venda antes de enviar')
    expect(sendDisabledReason(false, true)).toBeNull()
  })
})
