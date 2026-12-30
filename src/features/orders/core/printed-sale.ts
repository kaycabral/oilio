import { formatQuantityWithUnit, type Address, type PaymentMethod } from '@/domain'
import { PAYMENT_LABEL } from '@/features/orders/core/order-detail-format'
import { discountLine, QUOTE_DISCLAIMER, type QuoteLine } from '@/features/orders/core/quote'
import { formatBRLFromCents } from '@cbrl/br/money'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { formatPostalCode } from '@cbrl/br/postal-code'
import { formatCnpj } from '@cbrl/br/tax-id'

type PrintedPayment = { method: PaymentMethod; amountCents: number }

/** @remarks `payments` null: an open sale, printed as a quote. Otherwise a closed one, printed as a receipt. */
export type PrintedSale = {
  payments: readonly PrintedPayment[] | null
  closedAt: Date | null
  cnpj: string | null
  storeName: string
  unitName: string
  address: Address
  phone: string
  logoUrl: string | null
  receiptLogoUrl: string | null
  number: number | undefined
  customerName: string | null
  printedAt: Date
  timeZone: string
  lines: readonly (QuoteLine & { unitPriceCents: number })[]
  subtotalCents: number
  discountCents: number
  discountPercent: number | null
  totalCents: number
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char)
}

export function formatStoreAddress(address: Address): string {
  const street = [address.street, address.number, address.complement]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(', ')
  const city = [address.city.trim(), address.state.trim()].filter(Boolean).join(' – ')
  const postalCode = address.postalCode.trim()
  return [
    street,
    address.neighborhood.trim(),
    city,
    postalCode ? `CEP ${formatPostalCode(postalCode)}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

const STYLE = `
@page { margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0 }
body { background: #fff; color: #000; font: 11pt/1.4 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif }
table { width: 100%; border-collapse: collapse }
td, th { text-align: left; vertical-align: top; font-weight: inherit }
.sheet { max-width: 210mm; margin: 0 auto }
.sheet > * > tr > td { padding: 0 14mm }
.edge { height: 12mm }
.head { display: flex; gap: 6mm; align-items: center; padding-bottom: 5mm; border-bottom: 1px solid #000 }
.logo { max-width: 40mm; max-height: 24mm; object-fit: contain }
.logo-narrow { display: none }
h1 { font-size: 16pt; line-height: 1.2; overflow-wrap: anywhere }
.meta { display: flex; justify-content: space-between; gap: 6mm; padding: 5mm 0 }
h2 { font-size: 13pt }
.small { font-size: 9.5pt }
.dates { text-align: right }
.totals .paid { margin-top: 3mm; font-size: 9.5pt; font-weight: 600 }
.items th { font-size: 9.5pt; font-weight: 600; border-bottom: 1px solid #000; padding: 1.5mm 0 }
.items td { padding: 2mm 0; border-bottom: 1px solid #ccc }
.items tr, .totals { break-inside: avoid }
.items .name { width: 50%; padding-right: 4mm; overflow-wrap: anywhere }
.items .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums }
.totals { width: 75mm; margin: 4mm 0 6mm auto }
.totals div { display: flex; justify-content: space-between; gap: 4mm; font-variant-numeric: tabular-nums }
.totals .total { margin-top: 1.5mm; padding-top: 1.5mm; border-top: 1px solid #000; font-size: 13pt; font-weight: 700 }
@media (max-width: 110mm) {
  body { font-size: 9.5pt; line-height: 1.3 }
  .sheet > * > tr > td { padding: 0 3mm }
  .edge { height: 3mm }
  .head { display: block; text-align: center; padding-bottom: 2mm; border-bottom: 1px dashed #000 }
  .logo { display: none }
  .logo-narrow { display: block; max-width: 45mm; max-height: 20mm; margin: 0 auto 2mm }
  h1 { font-size: 12pt }
  h2 { font-size: 11pt }
  .small { font-size: 8.5pt }
  .dates { text-align: left }
  .meta { display: block; padding: 2mm 0; border-bottom: 1px dashed #000 }
  .items thead { display: none }
  .items, .items tbody { display: block }
  .items tr { display: flex; flex-wrap: wrap; column-gap: 1mm; padding: 1.5mm 0 }
  .items td { padding: 0; border: 0 }
  .items .name { width: 100%; font-weight: 600 }
  .items .price::before { content: "× " }
  .items .line-total { margin-left: auto }
  .totals { width: 100%; margin: 0 0 3mm; padding-top: 2mm; border-top: 1px dashed #000 }
  .totals .total { font-size: 12pt }
  .foot { text-align: center }
}
`

function logos(sale: PrintedSale): string {
  const image = (url: string | null, className: string) =>
    url ? `<img class="${className}" src="${escapeHtml(url)}" alt="">` : ''
  return image(sale.logoUrl, 'logo') + image(sale.receiptLogoUrl ?? sale.logoUrl, 'logo-narrow')
}

function itemRow(line: PrintedSale['lines'][number]): string {
  return `<tr><td class="name">${escapeHtml(line.name)}</td><td class="num">${escapeHtml(
    formatQuantityWithUnit(line.quantity, line.measureUnit),
  )}</td><td class="num price">${formatBRLFromCents(line.unitPriceCents)}</td><td class="num line-total">${formatBRLFromCents(line.totalCents)}</td></tr>`
}

function row(label: string, cents: number, sign = ''): string {
  return `<div><span>${escapeHtml(label)}</span><span>${sign}${formatBRLFromCents(cents)}</span></div>`
}

function totals(sale: PrintedSale): string {
  const discount = discountLine(sale.discountCents, sale.discountPercent)
  const breakdown = discount
    ? row('Subtotal', sale.subtotalCents) + row(discount.split(':')[0]!, sale.discountCents, '-')
    : ''
  const payments = (sale.payments ?? [])
    .map((payment) => row(PAYMENT_LABEL[payment.method], payment.amountCents))
    .join('')
  return `<div class="totals">${breakdown}<div class="total"><span>Total</span><span>${formatBRLFromCents(sale.totalCents)}</span></div>${payments ? `<p class="paid">Forma de pagamento</p>${payments}` : ''}</div>`
}

function paragraph(text: string, className = ''): string {
  return text ? `<p${className ? ` class="${className}"` : ''}>${escapeHtml(text)}</p>` : ''
}

function storeHeader(sale: PrintedSale): string {
  const contact = [
    sale.cnpj ? `CNPJ ${formatCnpj(sale.cnpj)}` : '',
    sale.phone ? formatBrazilPhone(sale.phone) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const unitName = sale.unitName === sale.storeName ? '' : sale.unitName
  return `<header class="head">${logos(sale)}<div><h1>${escapeHtml(sale.storeName)}</h1>${paragraph(unitName)}${paragraph(formatStoreAddress(sale.address), 'small')}${paragraph(contact, 'small')}</div></header>`
}

function dates(sale: PrintedSale): string {
  const format = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: sale.timeZone,
  })
  const closed = sale.closedAt ? `Venda em ${format.format(sale.closedAt)}` : ''
  return paragraph(closed) + paragraph(`Impresso em ${format.format(sale.printedAt)}`)
}

const RECEIPT_DISCLAIMER = 'Recibo, sem valor fiscal. Não substitui a nota fiscal.'

/** @remarks A self-contained page, no scripts, that fits the paper picked in the print dialog: a table on A4, a receipt on 58/80 mm rolls. The page has no margin (so browsers leave out their URL header) and the outer table's head and foot repeat the blank edge on every sheet. */
export function buildPrintedSaleHtml(sale: PrintedSale): string {
  const receipt = sale.payments !== null
  const kind = receipt ? 'Recibo' : 'Orçamento'
  const title = sale.number ? `${kind} #${sale.number}` : kind
  const customer = sale.customerName ? `Cliente: ${sale.customerName}` : ''
  const disclaimer = receipt
    ? RECEIPT_DISCLAIMER
    : `Orçamento, sem valor fiscal. ${QUOTE_DISCLAIMER}`

  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(`${title} · ${sale.storeName}`)}</title><style>${STYLE}</style></head>
<body><table class="sheet" role="presentation"><thead><tr><td class="edge"></td></tr></thead><tfoot><tr><td class="edge"></td></tr></tfoot><tbody><tr><td>
${storeHeader(sale)}
<section class="meta"><div><h2>${escapeHtml(title)}</h2>${paragraph(customer)}</div><div class="small dates">${dates(sale)}</div></section>
<table class="items"><thead><tr><th class="name">Item</th><th class="num">Qtd.</th><th class="num">Valor unit.</th><th class="num">Total</th></tr></thead><tbody>${sale.lines.map(itemRow).join('')}</tbody></table>
${totals(sale)}
<p class="foot small">${disclaimer}</p>
</td></tr></tbody></table></body></html>`
}
