import { formatBRLFromCents } from '@cbrl/br/money'

/** @remarks How a catalog price reads to people: hidden ("sob consulta"), a minimum ("a partir de") or the fixed value. */
export function catalogPriceLabel(priceCents: number | null, startingPrice: boolean): string {
  if (priceCents === null) return 'Sob consulta'
  const amount = formatBRLFromCents(priceCents)
  return startingPrice ? `a partir de ${amount}` : amount
}
