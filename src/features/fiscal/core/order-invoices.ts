import type { FiscalDocumentStatus, NfseDocumentStatus, OrderItemKind } from '@/domain'

export type OrderInvoicesInput = {
  items: readonly { kind: OrderItemKind }[]
  nfce: { enabled: boolean; statuses: readonly FiscalDocumentStatus[] } | null
  nfse: { enabled: boolean; statuses: readonly NfseDocumentStatus[] } | null
}

export type OrderInvoices = { nfce: boolean; nfse: boolean }

const LIVE_NFCE: readonly FiscalDocumentStatus[] = ['pending', 'contingency', 'authorized']
const LIVE_NFSE: readonly NfseDocumentStatus[] = ['pending', 'issued']

export function pendingOrderInvoices(input: OrderInvoicesInput): OrderInvoices {
  const hasProducts = input.items.some((item) => item.kind === 'product')
  const hasServices = input.items.some((item) => item.kind === 'service')
  return {
    nfce:
      hasProducts &&
      input.nfce?.enabled === true &&
      !input.nfce.statuses.some((status) => LIVE_NFCE.includes(status)),
    nfse:
      hasServices &&
      input.nfse?.enabled === true &&
      !input.nfse.statuses.some((status) => LIVE_NFSE.includes(status)),
  }
}

export function issuesBoth(invoices: OrderInvoices): boolean {
  return invoices.nfce && invoices.nfse
}

export type InvoiceResult = { ok: true; message?: string } | { ok: false; error: string }

export function combineInvoiceResults(results: {
  nfce: InvoiceResult | null
  nfse: InvoiceResult | null
}): InvoiceResult {
  const failures = [
    results.nfce && !results.nfce.ok ? `NFC-e: ${results.nfce.error}` : null,
    results.nfse && !results.nfse.ok ? `NFS-e: ${results.nfse.error}` : null,
  ].filter((failure): failure is string => failure !== null)
  if (failures.length > 0) return { ok: false, error: failures.join(' ') }
  return { ok: true, message: 'NFC-e e NFS-e emitidas' }
}
