import {
  computeItemLineTotal,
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
  unitPriceCents: number
  labelTotalCents?: number | null | undefined
}

export type QuoteSummary = {
  storeName: string
  number: number | undefined
  lines: readonly QuoteLine[]
  discountCents: number
  discountPercent: number | null
  totalCents: number
}

export function quoteSubtotalCents(lines: readonly QuoteLine[]): number {
  return lines.reduce((acc, line) => acc + computeItemLineTotal(line), 0)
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
      `• ${formatQuantityWithUnit(line.quantity, line.measureUnit)} ${line.name} — ${formatBRLFromCents(computeItemLineTotal(line))}`,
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

const DAY_MS = 24 * 60 * 60 * 1000

/** @remarks Calendar days in the viewer's timezone, so a quote sent last night reads "ontem" this morning. */
export function quoteSentLabel(
  sentAt: string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!sentAt) return null
  const sent = new Date(sentAt)
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.max(0, Math.round((startOf(now) - startOf(sent)) / DAY_MS))
  if (days === 0) return 'Enviado hoje'
  if (days === 1) return 'Enviado ontem'
  return `Enviado há ${days} dias`
}

export const PublicQuote = z.object({
  storeName: z.string(),
  unitName: z.string(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  number: z.number().int().positive(),
  status: z.enum(['open', 'closed']),
  createdAt: z.string(),
  sentAt: z.string().nullable(),
  items: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().positive(),
      measureUnit: MeasureUnit.catch('un'),
      unitPriceCents: z.number().int().min(0),
      labelTotalCents: z.number().int().positive().nullish(),
    }),
  ),
  discountCents: z.number().int().min(0),
  discountPercent: z.number().nullable(),
})
export type PublicQuote = z.infer<typeof PublicQuote>

export function publicQuoteTotals(quote: PublicQuote): {
  subtotalCents: number
  discountCents: number
  totalCents: number
} {
  const subtotalCents = quoteSubtotalCents(quote.items)
  const discountCents = Math.min(quote.discountCents, subtotalCents)
  return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents }
}

export function sendDisabledReason(dirty: boolean, hasSaleLine: boolean): string | null {
  if (dirty) return 'Salve a venda antes de enviar'
  if (!hasSaleLine) return 'Adicione itens à venda antes de enviar'
  return null
}
