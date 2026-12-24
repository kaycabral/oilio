import type { FiscalDocument, FiscalDocumentStatus } from '@/domain'

export type PosInvoice = {
  readonly documentId: string
  readonly status: FiscalDocumentStatus
}

export type PosInvoiceOutcome =
  | { readonly kind: 'issued'; readonly invoice: PosInvoice; readonly message: string }
  | { readonly kind: 'failed'; readonly invoice: PosInvoice | null; readonly message: string }

const PRINTABLE: ReadonlySet<FiscalDocumentStatus> = new Set(['authorized', 'contingency'])

const LIVE: ReadonlySet<FiscalDocumentStatus> = new Set(['authorized', 'contingency', 'cancelled'])

/** @remarks The note that stands for the sale: the live one (authorized, in contingency or cancelled) wins over failed attempts; documents come newest first. */
export function saleInvoice(documents: readonly FiscalDocument[]): PosInvoice | null {
  const doc = documents.find((d) => LIVE.has(d.status)) ?? documents[0]
  return doc ? { documentId: doc.id, status: doc.status } : null
}

export function isPrintable(invoice: PosInvoice | null): invoice is PosInvoice {
  return invoice !== null && PRINTABLE.has(invoice.status)
}

export function hasLiveInvoice(invoice: PosInvoice | null): boolean {
  return invoice !== null && LIVE.has(invoice.status)
}

/** @remarks The sale is already closed when the note is issued, so a failure never undoes it: the message says what happened and where to finish. */
export function invoiceOutcome(
  invoice: PosInvoice | null,
  error: string | null,
): PosInvoiceOutcome {
  if (invoice?.status === 'authorized') {
    return { kind: 'issued', invoice, message: 'NFC-e autorizada' }
  }
  if (invoice?.status === 'contingency') {
    return {
      kind: 'issued',
      invoice,
      message: 'NFC-e emitida em contingência: vai para a SEFAZ sozinha.',
    }
  }
  const reason = error ?? 'A SEFAZ ainda não respondeu.'
  return {
    kind: 'failed',
    invoice,
    message: `A nota não saiu. ${reason} Tente de novo em Últimas vendas.`,
  }
}
