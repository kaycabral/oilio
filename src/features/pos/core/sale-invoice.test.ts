import type { FiscalDocument } from '@/domain'
import { describe, expect, it } from 'vitest'
import { hasLiveInvoice, invoiceOutcome, isPrintable, saleInvoice } from './sale-invoice'

function doc(id: string, status: FiscalDocument['status']): FiscalDocument {
  return {
    id,
    orderId: 'o1',
    environment: 'homologation',
    series: 1,
    number: 1,
    status,
    accessKey: null,
    statusCode: null,
    statusMessage: null,
    protocol: null,
    authorizedAt: null,
    cancelProtocol: null,
    cancelledAt: null,
    totalCents: 100,
    contingencySince: null,
    contingencyRejectedAt: null,
    createdAt: '2026-12-24T12:00:00Z',
  }
}

describe('saleInvoice', () => {
  it('is null without documents', () => {
    expect(saleInvoice([])).toBeNull()
  })

  it('prefers the live note over a newer failed attempt', () => {
    expect(saleInvoice([doc('d2', 'rejected'), doc('d1', 'authorized')])).toEqual({
      documentId: 'd1',
      status: 'authorized',
    })
  })

  it('falls back to the latest attempt', () => {
    expect(saleInvoice([doc('d2', 'rejected'), doc('d1', 'pending')])).toEqual({
      documentId: 'd2',
      status: 'rejected',
    })
  })
})

describe('isPrintable and hasLiveInvoice', () => {
  it('prints authorized and contingency notes only', () => {
    expect(isPrintable({ documentId: 'd', status: 'authorized' })).toBe(true)
    expect(isPrintable({ documentId: 'd', status: 'contingency' })).toBe(true)
    expect(isPrintable({ documentId: 'd', status: 'cancelled' })).toBe(false)
    expect(isPrintable(null)).toBe(false)
  })

  it('treats a cancelled note as live, a rejected one as not', () => {
    expect(hasLiveInvoice({ documentId: 'd', status: 'cancelled' })).toBe(true)
    expect(hasLiveInvoice({ documentId: 'd', status: 'rejected' })).toBe(false)
    expect(hasLiveInvoice(null)).toBe(false)
  })
})

describe('invoiceOutcome', () => {
  it('reports an authorized note', () => {
    expect(invoiceOutcome({ documentId: 'd', status: 'authorized' }, null)).toEqual({
      kind: 'issued',
      invoice: { documentId: 'd', status: 'authorized' },
      message: 'NFC-e autorizada',
    })
  })

  it('reports a note in contingency as issued', () => {
    expect(invoiceOutcome({ documentId: 'd', status: 'contingency' }, null)).toMatchObject({
      kind: 'issued',
      message: 'NFC-e emitida em contingência: vai para a SEFAZ sozinha.',
    })
  })

  it('keeps the sale and says why the note failed', () => {
    expect(invoiceOutcome({ documentId: 'd', status: 'rejected' }, 'CPF inválido.')).toEqual({
      kind: 'failed',
      invoice: { documentId: 'd', status: 'rejected' },
      message: 'A nota não saiu. CPF inválido. Tente de novo em Últimas vendas.',
    })
  })

  it('has a default reason when none came back', () => {
    expect(invoiceOutcome(null, null).message).toBe(
      'A nota não saiu. A SEFAZ ainda não respondeu. Tente de novo em Últimas vendas.',
    )
  })
})
