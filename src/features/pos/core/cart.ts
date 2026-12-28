import {
  allowsFraction,
  computeItemLineTotal,
  MAX_ITEM_QUANTITY,
  normalizeSearch,
  parseQuantityInput,
  roundQuantity,
  searchWords,
  type MeasureUnit,
} from '@/domain'
import { labelTotalFits, matchScaleLabel, type ScaleLabelLayout } from '@/domain/utils/scale-label'
import { typedQuantity } from '@/features/orders/core/order-detail-format'
import { validateGtin } from '@/product'
import { z } from 'zod'

export interface PosProduct {
  readonly id: string
  readonly name: string
  readonly priceCents: number
  readonly measureUnit: MeasureUnit
  readonly sku: string | null
  readonly gtin14: string | null
}

export interface CartLine {
  readonly productId: string
  readonly name: string
  readonly unitPriceCents: number
  readonly measureUnit: MeasureUnit
  readonly quantity: number
  readonly labelTotalCents?: number
}

export interface Cart {
  readonly lines: readonly CartLine[]
  readonly lastProductId: string | null
}

export const EMPTY_CART: Cart = { lines: [], lastProductId: null }

export type ScanResolution =
  | {
      readonly kind: 'hit'
      readonly product: PosProduct
      readonly quantity: number
      readonly labelTotalCents?: number
    }
  | { readonly kind: 'search'; readonly term: string; readonly quantity: number }
  | { readonly kind: 'miss'; readonly code: string }
  | { readonly kind: 'invalid'; readonly error: string }

const MULTIPLIER = /^\s*(\d+(?:[.,]\d+)?)\s*[*xX]\s*(.*)$/

/**
 * @remarks Splits the "3*7891234567895" and "0,5*pão" shortcuts of a checkout
 * keyboard: the leading number is the quantity of what follows. Without it the
 * quantity is null (one unit, or the weight a scale label carries).
 */
export function splitQuantity(raw: string): { quantity: number | null; rest: string } {
  const match = MULTIPLIER.exec(raw)
  if (!match) return { quantity: null, rest: raw.trim() }
  return { quantity: parseQuantityInput(match[1] ?? ''), rest: (match[2] ?? '').trim() }
}

function acceptsQuantity(product: PosProduct, quantity: number): boolean {
  const rounded = roundQuantity(quantity)
  if (rounded <= 0 || rounded > MAX_ITEM_QUANTITY) return false
  return allowsFraction(product.measureUnit) || Number.isInteger(rounded)
}

type ProductIndex = {
  readonly byGtin: ReadonlyMap<string, PosProduct>
  readonly bySku: ReadonlyMap<string, PosProduct>
  readonly byId: ReadonlyMap<string, PosProduct>
  readonly scaleOptions: readonly (PosProduct & { code: string | null })[]
  readonly haystacks: readonly { product: PosProduct; name: string; text: string; digits: string }[]
}

const indexes = new WeakMap<readonly PosProduct[], ProductIndex>()

function firstBy(products: readonly PosProduct[], key: (p: PosProduct) => string | null) {
  const map = new Map<string, PosProduct>()
  for (const product of products) {
    const k = key(product)
    if (k !== null && !map.has(k)) map.set(k, product)
  }
  return map
}

/** @remarks Built once per catalog, so a scan is a map lookup and a search scans prepared text, whatever the catalog size. */
function indexOf(products: readonly PosProduct[]): ProductIndex {
  const cached = indexes.get(products)
  if (cached) return cached
  const index: ProductIndex = {
    byGtin: firstBy(products, (p) => p.gtin14),
    bySku: firstBy(products, (p) => (p.sku === null ? null : normalizeSearch(p.sku))),
    byId: firstBy(products, (p) => p.id),
    scaleOptions: products.map((p) => ({ ...p, code: p.sku })),
    haystacks: products.map((product) => {
      const text = normalizeSearch(
        [product.name, product.sku, product.gtin14].filter(Boolean).join(' '),
      )
      return { product, name: normalizeSearch(product.name), text, digits: text.replace(/\D/g, '') }
    }),
  }
  indexes.set(products, index)
  return index
}

function byCode(code: string, products: readonly PosProduct[]): PosProduct | null {
  const index = indexOf(products)
  const digits = code.replace(/\D/g, '')
  if (digits === code) {
    const validated = validateGtin(digits)
    if (validated.kind !== 'rejected') {
      const hit = index.byGtin.get(validated.gtin14)
      if (hit) return hit
    }
  }
  return index.bySku.get(normalizeSearch(code)) ?? null
}

function labelOf(from: { readonly labelTotalCents?: number }): { labelTotalCents?: number } {
  return from.labelTotalCents === undefined ? {} : { labelTotalCents: from.labelTotalCents }
}

/** @remarks "3*label" is three identical packages: the label's price or weight times the count, which must be whole. */
function scaleHit(
  product: PosProduct,
  scale: { readonly quantity: number; readonly labelTotalCents?: number },
  packages: number,
): ScanResolution {
  const quantity = roundQuantity(scale.quantity)
  if (!Number.isInteger(packages) || quantity > MAX_ITEM_QUANTITY) {
    return { kind: 'invalid', error: 'Quantidade inválida' }
  }
  return { kind: 'hit', product, quantity, ...labelOf(scale) }
}

/**
 * @remarks Reads what the cashier typed or the scanner sent, in the order a
 * supermarket checkout does: the product's barcode (GTIN) or internal code
 * (SKU), then a scale label (price or weight embedded in a "2…" EAN-13), and
 * finally — when there are letters — a search by name. An unknown numeric
 * code is a miss, never a guess.
 */
export function resolveScan(
  raw: string,
  products: readonly PosProduct[],
  scaleLayout: ScaleLabelLayout,
): ScanResolution | null {
  const { quantity, rest } = splitQuantity(raw)
  if (rest === '') return null
  if (quantity !== null && !(quantity > 0)) return { kind: 'invalid', error: 'Quantidade inválida' }

  const product = byCode(rest, products)
  if (product) {
    const wanted = quantity ?? 1
    if (!acceptsQuantity(product, wanted)) {
      return { kind: 'invalid', error: `${product.name} só é vendido em unidades inteiras` }
    }
    return { kind: 'hit', product, quantity: roundQuantity(wanted) }
  }

  const packages = quantity ?? 1
  const scale = matchScaleLabel(rest, scaleLayout, indexOf(products).scaleOptions, packages)
  if (scale) {
    const hit = indexOf(products).byId.get(scale.option.id)
    if (hit) return scaleHit(hit, scale, packages)
  }

  if (/\p{L}/u.test(rest)) return { kind: 'search', term: rest, quantity: quantity ?? 1 }
  return { kind: 'miss', code: rest }
}

/** @remarks Name search for items without a barcode (bread, produce): every word must match, names starting with the query first. */
export function searchProducts(
  products: readonly PosProduct[],
  term: string,
  limit = 8,
): PosProduct[] {
  const words = searchWords(term)
  if (words.length === 0) return []
  const first = words[0] ?? ''
  return indexOf(products)
    .haystacks.filter((h) =>
      words.every((w) => {
        if (h.text.includes(w)) return true
        const wordDigits = w.replace(/\D/g, '')
        return wordDigits.length > 0 && wordDigits === w && h.digits.includes(wordDigits)
      }),
    )
    .sort((a, b) => {
      const aStarts = a.name.startsWith(first) ? 0 : 1
      const bStarts = b.name.startsWith(first) ? 0 : 1
      return aStarts - bStarts || a.product.name.localeCompare(b.product.name, 'pt-BR')
    })
    .slice(0, limit)
    .map((h) => h.product)
}

/**
 * @remarks A unit item scanned again adds to its line, as on a supermarket
 * receipt; a weighed item (kg, L…) is always a new line, since each weighing is
 * a different package.
 */
export function addToCart(
  cart: Cart,
  product: PosProduct,
  quantity: number,
  labelTotalCents?: number,
): Cart {
  const merge = !allowsFraction(product.measureUnit)
  const index = merge ? cart.lines.findIndex((l) => l.productId === product.id) : -1
  if (index >= 0) {
    const lines = cart.lines.map((line, i) =>
      i === index
        ? {
            ...line,
            quantity: Math.min(MAX_ITEM_QUANTITY, roundQuantity(line.quantity + quantity)),
          }
        : line,
    )
    return { lines, lastProductId: product.id }
  }
  const line: CartLine = {
    productId: product.id,
    name: product.name,
    unitPriceCents: product.priceCents,
    measureUnit: product.measureUnit,
    quantity: roundQuantity(quantity),
    ...(labelTotalCents === undefined || merge ? {} : { labelTotalCents }),
  }
  return { lines: [...cart.lines, line], lastProductId: product.id }
}

export function setLineQuantity(cart: Cart, index: number, quantity: number): Cart {
  const line = cart.lines[index]
  if (!line) return cart
  if (!(quantity > 0)) return removeLine(cart, index)
  const step = allowsFraction(line.measureUnit) ? roundQuantity(quantity) : Math.round(quantity)
  const clamped = Math.min(MAX_ITEM_QUANTITY, Math.max(step, 0))
  if (clamped <= 0) return removeLine(cart, index)
  if (clamped === line.quantity) return { ...cart, lastProductId: line.productId }
  const { labelTotalCents: _label, ...weighed } = line
  return {
    lines: cart.lines.map((l, i) => (i === index ? { ...weighed, quantity: clamped } : l)),
    lastProductId: line.productId,
  }
}

/**
 * @remarks What the cashier typed in a line's quantity field: comma decimals
 * for units sold in fractions (kg, m³, milheiro), whole numbers otherwise; zero
 * removes the line and anything unreadable keeps the line as it was.
 */
export function editLineQuantity(cart: Cart, index: number, raw: string): Cart {
  const line = cart.lines[index]
  const quantity = line ? typedQuantity(raw, line.measureUnit) : null
  if (quantity === null) return cart
  if (quantity === 0) return removeLine(cart, index)
  return setLineQuantity(cart, index, quantity)
}

export function removeLine(cart: Cart, index: number): Cart {
  if (!cart.lines[index]) return cart
  const lines = cart.lines.filter((_, i) => i !== index)
  return { lines, lastProductId: lines.at(-1)?.productId ?? null }
}

export function lineTotalCents(line: CartLine): number {
  return computeItemLineTotal(line)
}

export interface CartTotals {
  readonly totalCents: number
  readonly lineCount: number
  readonly itemCount: number
}

/** @remarks "Itens" counts packages: a weighed line is one item, a unit line counts its quantity. */
export function cartTotals(cart: Cart): CartTotals {
  return cart.lines.reduce<CartTotals>(
    (acc, line) => ({
      totalCents: acc.totalCents + lineTotalCents(line),
      lineCount: acc.lineCount + 1,
      itemCount: acc.itemCount + (allowsFraction(line.measureUnit) ? 1 : line.quantity),
    }),
    { totalCents: 0, lineCount: 0, itemCount: 0 },
  )
}

export function cartSnapshot(cart: Cart): string {
  return JSON.stringify(cart)
}

const KeptCart = z.object({
  lines: z.array(
    z
      .object({
        productId: z.string(),
        quantity: z.number().positive(),
        labelTotalCents: z.number().int().positive().optional(),
      })
      .nullable()
      .catch(null),
  ),
})

/**
 * @remarks Restores a cart kept across a reload, keeping only lines whose
 * product is still on sale and refreshing name, price and unit from the catalog.
 */
export function restoreCart(raw: string | null, products: readonly PosProduct[]): Cart {
  if (!raw) return EMPTY_CART
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return EMPTY_CART
  }
  const kept = KeptCart.safeParse(json)
  if (!kept.success) return EMPTY_CART
  const byId = new Map(products.map((p) => [p.id, p]))
  const lines = kept.data.lines.flatMap((line) => {
    const product = line ? byId.get(line.productId) : undefined
    if (!line || !product || !acceptsQuantity(product, line.quantity)) return []
    const { labelTotalCents } = line
    const quantity = roundQuantity(line.quantity)
    const labelled =
      labelTotalCents !== undefined &&
      labelTotalFits(labelTotalCents, { quantity, unitPriceCents: product.priceCents })
    return [
      {
        productId: product.id,
        name: product.name,
        unitPriceCents: product.priceCents,
        measureUnit: product.measureUnit,
        quantity,
        ...(labelled ? { labelTotalCents } : {}),
      },
    ]
  })
  return { lines, lastProductId: lines.at(-1)?.productId ?? null }
}

export type ScanStep =
  | {
      readonly kind: 'add'
      readonly product: PosProduct
      readonly quantity: number
      readonly labelTotalCents?: number
    }
  | { readonly kind: 'finish' }
  | { readonly kind: 'error'; readonly text: string; readonly clear: boolean }
  | { readonly kind: 'none' }

/**
 * @remarks What Enter on the scan field does: add the read product (or the
 * highlighted search result), explain a miss, or — on an empty field, like the
 * supermarket "subtotal" key — finish the sale once a payment is chosen.
 */
const CATALOG_LOADING = 'O catálogo ainda está carregando. Bipe de novo em instantes.'

export function nextScanStep(input: {
  readonly resolution: ScanResolution | null
  readonly results: readonly PosProduct[]
  readonly highlight: number
  readonly hasLines: boolean
  readonly hasMethod: boolean
  readonly ready: boolean
  readonly catalogReady: boolean
}): ScanStep {
  const { resolution } = input
  const notFound =
    resolution?.kind === 'miss' || (resolution?.kind === 'search' && input.results.length === 0)
  if (notFound && !input.catalogReady) {
    return { kind: 'error', text: CATALOG_LOADING, clear: false }
  }
  if (resolution === null) {
    if (input.ready) return { kind: 'finish' }
    if (input.hasLines && !input.hasMethod) {
      return { kind: 'error', text: 'Escolha a forma de pagamento (F1–F4)', clear: false }
    }
    return { kind: 'none' }
  }
  switch (resolution.kind) {
    case 'hit':
      return {
        kind: 'add',
        product: resolution.product,
        quantity: resolution.quantity,
        ...labelOf(resolution),
      }
    case 'search': {
      const picked = input.results[input.highlight] ?? input.results[0]
      return picked
        ? { kind: 'add', product: picked, quantity: resolution.quantity }
        : {
            kind: 'error',
            text: `Nenhum produto encontrado para “${resolution.term}”`,
            clear: false,
          }
    }
    case 'miss':
      return {
        kind: 'error',
        text: `Código ${resolution.code} não está no catálogo desta unidade`,
        clear: true,
      }
    case 'invalid':
      return { kind: 'error', text: resolution.error, clear: false }
  }
}
