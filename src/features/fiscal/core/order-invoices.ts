import {
  computeItemLineTotal,
  type FiscalDocumentStatus,
  type NfeDocumentStatus,
  type NfePurpose,
  type NfseDocumentStatus,
  type OrderItemKind,
} from '@/domain'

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

export type SaleInvoiceModel = 'nfce' | 'nfe'

/** @remarks A sale is documented by one model only: the authorized one (NFC-e also in contingency) locks out the other, as the database does. */
export function issuedSaleModel(input: {
  nfceStatuses: readonly FiscalDocumentStatus[]
  nfeDocuments: readonly { purpose: NfePurpose; status: NfeDocumentStatus }[]
}): SaleInvoiceModel | null {
  if (input.nfceStatuses.some((status) => status === 'authorized' || status === 'contingency'))
    return 'nfce'
  if (input.nfeDocuments.some((d) => d.purpose === 'sale' && d.status === 'authorized'))
    return 'nfe'
  return null
}

export type NfceBuyerOrder = {
  items: readonly { kind: OrderItemKind; quantity: number; unitPriceCents: number }[]
  subtotalCents: number
  discountCents: number
}

/** @remarks Mirrors the issuer: the NFC-e lists only products, with their share of the discount; above the unit threshold the buyer must be identified. */
export function nfceBuyerRequired(order: NfceBuyerOrder, thresholdCents: number | null): boolean {
  if (thresholdCents === null) return false
  const productsCents = order.items
    .filter((item) => item.kind === 'product')
    .reduce((sum, item) => sum + computeItemLineTotal(item), 0)
  const discountShare =
    order.subtotalCents > 0
      ? Math.round((order.discountCents * productsCents) / order.subtotalCents)
      : 0
  return productsCents - discountShare > thresholdCents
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
