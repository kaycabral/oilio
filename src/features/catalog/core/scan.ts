import { parseQuantityInput, roundQuantity } from '@/domain'
import { validateGtin } from '@/product'
import { parseCentsInput } from '@/shared/form-data'

export const PLACEHOLDER_PREFIX = 'Produto '
export const MAX_SCAN_QUANTITY = 100_000

export interface ScanInput {
  readonly gtin14: string
  readonly quantity: number
  readonly priceCents: number | null
}

export type ScanOutcome = 'created' | 'counted'

export type ScanResult =
  | {
      readonly ok: true
      readonly outcome: ScanOutcome
      readonly code: string
      readonly name: string
      readonly stock: number
      readonly priced: boolean
      readonly quantity: number
    }
  | { readonly ok: false; readonly code: string; readonly error: string }

export function displayCode(gtin14: string): string {
  return gtin14.startsWith('0') ? gtin14.slice(1) : gtin14
}

/** @remarks Name a scanned item carries until the shared base knows the product. */
export function placeholderName(gtin14: string): string {
  return `${PLACEHOLDER_PREFIX}${displayCode(gtin14)}`
}

/**
 * @remarks Reads one scan: the code must be a valid GTIN, the quantity defaults to
 * 1 and the price is optional (blank leaves the item unpriced, out of sale).
 */
export function parseScanInput(raw: {
  readonly code: string
  readonly quantity: string
  readonly price: string
}): ScanInput | string {
  const validated = validateGtin(raw.code.replace(/\D/g, ''))
  if (validated.kind === 'rejected') return 'Código de barras inválido'
  const quantity = raw.quantity.trim() === '' ? 1 : parseQuantityInput(raw.quantity)
  if (quantity === null || quantity <= 0 || quantity > MAX_SCAN_QUANTITY) {
    return 'Quantidade inválida'
  }
  let priceCents: number | null = null
  if (raw.price.trim() !== '') {
    priceCents = parseCentsInput(raw.price)
    if (priceCents === null || priceCents <= 0) return 'Preço inválido'
  }
  return { gtin14: validated.gtin14, quantity: roundQuantity(quantity), priceCents }
}
