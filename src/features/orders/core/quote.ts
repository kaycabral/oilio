import {
  formatPercent,
  formatQuantityWithUnit,
  MeasureUnit,
  type MeasureUnit as MeasureUnitType,
} from '@/domain'
import { formatBRLFromCents } from '@cbrl/br/money'
import { z } from 'zod'

export const QUOTE_DISCLAIMER = 'Valores sujeitos a alteração.'

export function quotePath(token: string): string {
  return `/q/${token}`
}

export function formatOrderNumber(number: number | undefined): string | null {
  return number ? `#${number}` : null
}

export type QuoteLine = {
  name: string
  quantity: number
  measureUnit: MeasureUnitType
  totalCents: number
}

export type QuoteSummary = {
  storeName: string
  number: number | undefined
  lines: readonly QuoteLine[]
  discountCents: number
  discountPercent: number | null
  totalCents: number
}

export function discountLine(discountCents: number, discountPercent: number | null): string | null {
  if (discountCents <= 0) return null
  const label = discountPercent ? `Desconto (${formatPercent(discountPercent)}%)` : 'Desconto'
  return `${label}: -${formatBRLFromCents(discountCents)}`
}

function firstName(name: string | null): string | null {
  const first = name?.trim().split(/\s+/)[0]
  return first ? first : null
}

/** @remarks Plain-text quote for WhatsApp: greeting, one line per item, discount, total, the link and the price disclaimer. Readable even if the customer never opens the link. */
export function buildQuoteMessage(
  quote: QuoteSummary & { customerName: string | null; url: string },
): string {
  const greeting = firstName(quote.customerName)
  const number = formatOrderNumber(quote.number)
  const lines = quote.lines.map(
    (line) =>
      `• ${formatQuantityWithUnit(line.quantity, line.measureUnit)} ${line.name} — ${formatBRLFromCents(line.totalCents)}`,
  )
  const discount = discountLine(quote.discountCents, quote.discountPercent)
  return [
    greeting ? `Olá, ${greeting}!` : 'Olá!',
    `Segue o orçamento${number ? ` ${number}` : ''} da ${quote.storeName}:`,
    '',
    ...lines,
    '',
    ...(discount ? [discount] : []),
    `*Total: ${formatBRLFromCents(quote.totalCents)}*`,
    '',
    `Ver orçamento: ${quote.url}`,
    QUOTE_DISCLAIMER,
  ].join('\n')
}

export const PublicQuote = z.object({
  storeName: z.string(),
  unitName: z.string(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  number: z.number().int().positive(),
  status: z.enum(['open', 'closed']),
  createdAt: z.string(),
  items: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().positive(),
      measureUnit: MeasureUnit.catch('un'),
      unitPriceCents: z.number().int().min(0),
      totalCents: z.number().int().min(0),
    }),
  ),
  subtotalCents: z.number().int().min(0),
  discountCents: z.number().int().min(0),
  discountPercent: z.number().nullable(),
  totalCents: z.number().int().min(0),
})
export type PublicQuote = z.infer<typeof PublicQuote>

export function sendDisabledReason(dirty: boolean, hasSaleLine: boolean): string | null {
  if (dirty) return 'Salve a venda antes de enviar'
  if (!hasSaleLine) return 'Adicione itens à venda antes de enviar'
  return null
}

export function printDisabledReason(draftValid: boolean, hasSaleLine: boolean): string | null {
  if (!hasSaleLine) return 'Adicione itens à venda antes de imprimir'
  if (!draftValid) return 'Corrija o desconto antes de imprimir'
  return null
}
