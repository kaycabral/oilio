import {
  combineInvoiceResults,
  issuesBoth,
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
