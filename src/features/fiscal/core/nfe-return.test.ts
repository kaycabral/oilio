import type { NfeDocument } from '@/domain'
import { parseNfeReturnForm, returnableLines } from '@/features/fiscal/core/nfe-return'
import { describe, expect, it } from 'vitest'

function document(overrides: Partial<NfeDocument>): NfeDocument {
  return {
    id: 'ret',
    orderId: 'ord',
    purpose: 'return',
    returnsId: 'sale',
    recipientName: 'Maria',
    environment: 'homologation',
    series: 1,
    number: 2,
    status: 'authorized',
    contingency: false,
    accessKey: null,
    statusMessage: null,
    protocol: null,
    authorizedAt: null,
    cancelProtocol: null,
    cancelledAt: null,
    totalCents: null,
    hasDanfe: false,
    corrections: [],
    returnedItems: [{ index: 0, quantity: 1 }],
    createdAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  }
}

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

const ITEMS = [
  { kind: 'product', name: 'Pomada', quantity: 3 },
  { kind: 'service', name: 'Corte', quantity: 1 },
  { kind: 'product', name: 'Óleo', quantity: 1 },
]

describe('returnableLines', () => {
  it('subtracts live returns of the sale and skips services', () => {
    expect(
      returnableLines(
        ITEMS,
        [
          document({}),
          document({ id: 'rej', status: 'rejected', returnedItems: [{ index: 0, quantity: 2 }] }),
          document({ id: 'other', returnsId: 'x', returnedItems: [{ index: 2, quantity: 1 }] }),
        ],
        'sale',
      ),
    ).toEqual([
      { index: 0, name: 'Pomada', sold: 3, remaining: 2 },
      { index: 2, name: 'Óleo', sold: 1, remaining: 1 },
    ])
  })
})

describe('parseNfeReturnForm', () => {
  it('reads the quantities to return and ignores blanks and zeros', () => {
    expect(
      parseNfeReturnForm(
        form({
          orderId: 'ord',
          documentId: 'sale',
          'quantity-0': '1,5',
          'quantity-2': '',
          'quantity-4': '0',
        }),
      ),
    ).toEqual({ orderId: 'ord', documentId: 'sale', items: [{ index: 0, quantity: 1.5 }] })
  })

  it.each([
    [{ orderId: '', documentId: 'sale' }, 'Nota não informada'],
    [{ orderId: 'ord', documentId: 'sale' }, 'Informe a quantidade a devolver'],
    [{ orderId: 'ord', documentId: 'sale', 'quantity-0': '-1' }, 'Quantidade inválida'],
    [{ orderId: 'ord', documentId: 'sale', 'quantity-x': '1' }, 'Informe a quantidade a devolver'],
  ])('refuses %o', (values, error) => {
    expect(parseNfeReturnForm(form(values))).toBe(error)
  })
})
