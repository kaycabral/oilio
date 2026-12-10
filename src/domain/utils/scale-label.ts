export type ScaleLabelLayout = {
  readonly codeLength: 4 | 5 | 6
  readonly value: 'price' | 'weight'
}

export type ScaleLabel = {
  readonly productCode: string
  readonly priceCents?: number
  readonly weightKg?: number
}

export const DEFAULT_SCALE_LAYOUT: ScaleLabelLayout = { codeLength: 5, value: 'price' }

function ean13CheckDigit(first12: string): number {
  const sum = [...first12].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0,
  )
  return (10 - (sum % 10)) % 10
}

export function parseScaleLabel(barcode: string, layout: ScaleLabelLayout): ScaleLabel | null {
  const code = barcode.trim()
  if (!/^2\d{12}$/.test(code)) return null
  if (ean13CheckDigit(code.slice(0, 12)) !== Number(code[12])) return null
  const productCode = code.slice(1, 1 + layout.codeLength)
  const value = Number(code.slice(7, 12))
  return layout.value === 'price'
    ? { productCode, priceCents: value }
    : { productCode, weightKg: value / 1000 }
}

export function weightFromPrice(totalCents: number, pricePerKgCents: number): number | null {
  if (!(pricePerKgCents > 0)) return null
  return Math.round((totalCents / pricePerKgCents) * 1000) / 1000
}

function sameCode(a: string, b: string): boolean {
  return a.replace(/^0+/, '') === b.replace(/^0+/, '')
}

export type ScaleMatch<T> = { readonly option: T; readonly quantity: number }

export function matchScaleLabel<T extends { code: string | null; priceCents: number }>(
  barcode: string,
  layout: ScaleLabelLayout,
  options: readonly T[],
): ScaleMatch<T> | null {
  const label = parseScaleLabel(barcode, layout)
  if (!label) return null
  const option = options.find((o) => o.code !== null && sameCode(o.code, label.productCode))
  if (!option) return null
  const quantity =
    label.weightKg ?? weightFromPrice(label.priceCents ?? 0, option.priceCents) ?? null
  return quantity && quantity > 0 ? { option, quantity } : null
}
