export const DISCOUNT_MODES = ['amount', 'percent'] as const
export type DiscountMode = (typeof DISCOUNT_MODES)[number]

export const MAX_DISCOUNT_PERCENT = 100

const PERCENT_FRACTION_DIGITS = 2

/** @remarks Reads "10", "7,5" or "7.5"; null unless it is a number in (0, 100]. Keeps two decimals. */
export function parsePercentInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.')
  if (normalized === '' || !/^\d+(\.\d+)?$/.test(normalized)) return null
  const factor = 10 ** PERCENT_FRACTION_DIGITS
  const value = Math.round(Number(normalized) * factor) / factor
  return value > 0 && value <= MAX_DISCOUNT_PERCENT ? value : null
}

/** @remarks The percentage is scaled to an integer first: 250 * 64.6 is 16149.999… in floating point and would lose the cent. */
export function percentDiscountCents(subtotalCents: number, percent: number): number {
  const factor = 10 ** PERCENT_FRACTION_DIGITS
  return Math.round((subtotalCents * Math.round(percent * factor)) / (100 * factor))
}

export function formatPercent(percent: number): string {
  return percent.toLocaleString('pt-BR', { maximumFractionDigits: PERCENT_FRACTION_DIGITS })
}
