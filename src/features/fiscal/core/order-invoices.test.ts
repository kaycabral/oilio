import {
  combineInvoiceResults,
  issuedSaleModel,
  issuesBoth,
  nfceBuyerRequired,
  pendingOrderInvoices,
} from '@/features/fiscal/core/order-invoices'
import { describe, expect, it } from 'vitest'

const mixed = [{ kind: 'product' as const }, { kind: 'service' as const }]

describe('pendingOrderInvoices', () => {
  it('issues both when the order has products and services and both are on', () => {
    const invoices = pendingOrderInvoices({
      items: mixed,
      nfce: { enabled: true, statuses: ['rejected'] },
      nfse: { enabled: true, statuses: [] },
    })
    expect(invoices).toEqual({ nfce: true, nfse: true })
    expect(issuesBoth(invoices)).toBe(true)
  })

  it('skips what is already issued, disabled or absent', () => {
    expect(
      pendingOrderInvoices({
        items: mixed,
        nfce: { enabled: true, statuses: ['contingency'] },
        nfse: { enabled: false, statuses: [] },
      }),
    ).toEqual({ nfce: false, nfse: false })
    expect(
      pendingOrderInvoices({
        items: [{ kind: 'service' }],
        nfce: { enabled: true, statuses: [] },
        nfse: null,
      }),
    ).toEqual({ nfce: false, nfse: false })
  })
})

describe('issuedSaleModel', () => {
  it('locks the sale to the model already authorized', () => {
    expect(issuedSaleModel({ nfceStatuses: ['contingency'], nfeDocuments: [] })).toBe('nfce')
    expect(
      issuedSaleModel({
        nfceStatuses: ['rejected'],
        nfeDocuments: [{ purpose: 'sale', status: 'authorized' }],
      }),
    ).toBe('nfe')
  })

  it('leaves the sale open while nothing of sale is authorized', () => {
    expect(
      issuedSaleModel({
        nfceStatuses: ['cancelled', 'pending'],
        nfeDocuments: [
          { purpose: 'sale', status: 'cancelled' },
          { purpose: 'return', status: 'authorized' },
        ],
      }),
    ).toBeNull()
  })
})

describe('nfceBuyerRequired', () => {
  const order = {
    items: [
      { kind: 'product' as const, quantity: 2, unitPriceCents: 15000 },
      { kind: 'service' as const, quantity: 1, unitPriceCents: 10000 },
    ],
    subtotalCents: 40000,
    discountCents: 4000,
  }

  it('asks for the buyer when the products pass the threshold after their discount share', () => {
    expect(nfceBuyerRequired(order, 20000)).toBe(true)
    expect(nfceBuyerRequired(order, 27000)).toBe(false)
  })

  it('totals a fractional line to the cent, like the sale', () => {
    const items = [{ kind: 'product' as const, quantity: 0.018, unitPriceCents: 1750 }]
    expect(nfceBuyerRequired({ items, subtotalCents: 32, discountCents: 0 }, 31)).toBe(true)
  })

  it('never asks without a threshold or without a subtotal', () => {
    expect(nfceBuyerRequired(order, null)).toBe(false)
    expect(nfceBuyerRequired({ items: [], subtotalCents: 0, discountCents: 0 }, 0)).toBe(false)
  })
})

describe('combineInvoiceResults', () => {
  it('reports success when both went through', () => {
    expect(combineInvoiceResults({ nfce: { ok: true }, nfse: { ok: true } })).toEqual({
      ok: true,
      message: 'NFC-e e NFS-e emitidas',
    })
  })

  it('names each failure', () => {
    expect(
      combineInvoiceResults({
        nfce: { ok: false, error: 'sem NCM' },
        nfse: { ok: true },
      }),
    ).toEqual({ ok: false, error: 'NFC-e: sem NCM' })
  })
})
