import { DEFAULT_SCALE_LAYOUT } from '@/domain/utils/scale-label'
import { describe, expect, it } from 'vitest'
import {
  addToCart,
  cartSnapshot,
  cartTotals,
  editLineQuantity,
  EMPTY_CART,
  lineTotalCents,
  nextScanStep,
  removeLine,
  resolveScan,
  restoreCart,
  searchProducts,
  setLineQuantity,
  splitQuantity,
  type PosProduct,
} from './cart'

const MILK: PosProduct = {
  id: 'milk',
  name: 'Leite Integral 1L',
  priceCents: 549,
  measureUnit: 'un',
  sku: 'LEI-01',
  gtin14: '07891234567895',
}
const BREAD: PosProduct = {
  id: 'bread',
  name: 'Pão Francês',
  priceCents: 1890,
  measureUnit: 'kg',
  sku: '00012',
  gtin14: null,
}
const COFFEE: PosProduct = {
  id: 'coffee',
  name: 'Café Torrado 500g',
  priceCents: 1999,
  measureUnit: 'un',
  sku: null,
  gtin14: '07898923820347',
}
const PRODUCTS = [MILK, BREAD, COFFEE]

function ean13(first12: string): string {
  const sum = [...first12].reduce((t, d, i) => t + Number(d) * (i % 2 === 0 ? 1 : 3), 0)
  return `${first12}${(10 - (sum % 10)) % 10}`
}

describe('splitQuantity', () => {
  it('reads the "n*code" shortcut with a comma or dot decimal', () => {
    expect(splitQuantity('3*7891234567895')).toEqual({ quantity: 3, rest: '7891234567895' })
    expect(splitQuantity(' 0,5 x pão ')).toEqual({ quantity: 0.5, rest: 'pão' })
    expect(splitQuantity('2X cafe')).toEqual({ quantity: 2, rest: 'cafe' })
  })

  it('leaves a plain code untouched', () => {
    expect(splitQuantity(' 7891234567895 ')).toEqual({ quantity: null, rest: '7891234567895' })
  })
})

describe('resolveScan', () => {
  it('ignores an empty read', () => {
    expect(resolveScan('   ', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toBeNull()
    expect(resolveScan('3*', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toBeNull()
  })

  it('finds a product by its EAN-13, as the scanner sends it', () => {
    expect(resolveScan('7891234567895', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'hit',
      product: MILK,
      quantity: 1,
    })
  })

  it('finds a product by its internal code, case-insensitive', () => {
    expect(resolveScan('lei-01', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toMatchObject({
      kind: 'hit',
      product: MILK,
    })
  })

  it('applies the quantity shortcut', () => {
    expect(resolveScan('6*7898923820347', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'hit',
      product: COFFEE,
      quantity: 6,
    })
  })

  it('refuses a fraction of a unit item', () => {
    expect(resolveScan('1,5*7891234567895', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'invalid',
      error: 'Leite Integral 1L só é vendido em unidades inteiras',
    })
  })

  it('refuses a zero quantity', () => {
    expect(resolveScan('0*7891234567895', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'invalid',
      error: 'Quantidade inválida',
    })
  })

  it('reads a scale label priced in cents into a weight', () => {
    const label = ean13('200012000945')
    expect(resolveScan(label, PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'hit',
      product: BREAD,
      quantity: 0.5,
      labelTotalCents: 945,
    })
  })

  it('multiplies a scale label by the number of packages', () => {
    const label = ean13('200012000945')
    expect(resolveScan(`3*${label}`, PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'hit',
      product: BREAD,
      quantity: 1.5,
      labelTotalCents: 2835,
    })
  })

  it.each(['0,5', '99999999'])('refuses %s packages of a scale label', (packages) => {
    const label = ean13('200012000945')
    expect(resolveScan(`${packages}*${label}`, PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'invalid',
      error: 'Quantidade inválida',
    })
  })

  it('turns text into a name search, keeping the quantity', () => {
    expect(resolveScan('2*pao', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'search',
      term: 'pao',
      quantity: 2,
    })
    expect(resolveScan('cafe', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'search',
      term: 'cafe',
      quantity: 1,
    })
  })

  it('reports an unknown numeric code as a miss', () => {
    expect(resolveScan('7890000000000', PRODUCTS, DEFAULT_SCALE_LAYOUT)).toEqual({
      kind: 'miss',
      code: '7890000000000',
    })
  })
})

describe('searchProducts', () => {
  it('matches accent-insensitive, names starting with the query first', () => {
    const extra: PosProduct = { ...COFFEE, id: 'cream', name: 'Creme com café' }
    expect(searchProducts([...PRODUCTS, extra], 'cafe').map((p) => p.id)).toEqual([
      'coffee',
      'cream',
    ])
  })

  it('returns nothing for a blank query and honours the limit', () => {
    expect(searchProducts(PRODUCTS, '  ')).toEqual([])
    expect(searchProducts(PRODUCTS, 'l', 1)).toHaveLength(1)
  })
})

describe('cart', () => {
  it('merges a unit item scanned again and marks it as the last', () => {
    const cart = addToCart(addToCart(addToCart(EMPTY_CART, MILK, 1), COFFEE, 1), MILK, 2)
    expect(cart.lines.map((l) => [l.productId, l.quantity])).toEqual([
      ['milk', 3],
      ['coffee', 1],
    ])
    expect(cart.lastProductId).toBe('milk')
  })

  it('keeps every weighing of a weighed item on its own line', () => {
    const cart = addToCart(addToCart(EMPTY_CART, BREAD, 0.5), BREAD, 0.25)
    expect(cart.lines.map((l) => l.quantity)).toEqual([0.5, 0.25])
  })

  it('caps a merged quantity at the order maximum', () => {
    const cart = addToCart(addToCart(EMPTY_CART, MILK, 99_999), MILK, 5)
    expect(cart.lines[0]?.quantity).toBe(99_999)
  })

  it('sets a quantity, rounding units to whole numbers', () => {
    const cart = addToCart(EMPTY_CART, MILK, 1)
    expect(setLineQuantity(cart, 0, 4.4).lines[0]?.quantity).toBe(4)
    const bread = addToCart(EMPTY_CART, BREAD, 1)
    expect(setLineQuantity(bread, 0, 0.3333).lines[0]?.quantity).toBe(0.333)
  })

  it('edits a typed quantity: comma decimals for fractional units, whole numbers otherwise', () => {
    const bricks: PosProduct = { ...MILK, id: 'brick', name: 'Tijolo', measureUnit: 'mil' }
    const cart = addToCart(addToCart(EMPTY_CART, bricks, 1), MILK, 1)
    expect(editLineQuantity(cart, 0, '1,25').lines[0]?.quantity).toBe(1.25)
    expect(editLineQuantity(cart, 1, '3,6').lines[1]?.quantity).toBe(4)
    expect(editLineQuantity(cart, 1, '0,2').lines[1]?.quantity).toBe(1)
    expect(editLineQuantity(cart, 0, '0').lines.map((l) => l.productId)).toEqual(['milk'])
    expect(editLineQuantity(cart, 0, 'abc')).toBe(cart)
    expect(editLineQuantity(cart, 0, '-2')).toBe(cart)
    expect(editLineQuantity(cart, 9, '2')).toBe(cart)
  })

  it('removes a line when its quantity drops to zero', () => {
    const cart = addToCart(addToCart(EMPTY_CART, MILK, 1), COFFEE, 1)
    expect(setLineQuantity(cart, 1, 0)).toEqual({
      lines: [cart.lines[0]],
      lastProductId: 'milk',
    })
    expect(setLineQuantity(cart, 0, 0.4).lines.map((l) => l.productId)).toEqual(['coffee'])
  })

  it('ignores an unknown line', () => {
    expect(setLineQuantity(EMPTY_CART, 3, 2)).toBe(EMPTY_CART)
    expect(removeLine(EMPTY_CART, 0)).toBe(EMPTY_CART)
  })

  it('clears the last marker when the cart empties', () => {
    expect(removeLine(addToCart(EMPTY_CART, MILK, 1), 0)).toEqual(EMPTY_CART)
  })

  it('totals lines with the order rounding and counts packages', () => {
    const cart = addToCart(addToCart(EMPTY_CART, MILK, 3), BREAD, 0.333)
    expect(lineTotalCents(cart.lines[1]!)).toBe(629)
    expect(cartTotals(cart)).toEqual({ totalCents: 3 * 549 + 629, lineCount: 2, itemCount: 4 })
  })
})

describe('printed price of a scale label', () => {
  const CHEESE: PosProduct = { ...BREAD, id: 'cheese', name: 'Queijo', priceCents: 12990 }
  const cart = addToCart(EMPTY_CART, CHEESE, 0.384, 4990)

  it('is what the line and the sale cost', () => {
    expect(lineTotalCents(cart.lines[0]!)).toBe(4990)
    expect(cartTotals(cart).totalCents).toBe(4990)
  })

  it('goes away when the weight is changed by hand', () => {
    expect(cartTotals(setLineQuantity(cart, 0, 0.384)).totalCents).toBe(4990)
    expect(cartTotals(setLineQuantity(cart, 0, 0.5)).totalCents).toBe(6495)
  })

  it('survives a reload unless the price per kg changed', () => {
    expect(cartTotals(restoreCart(cartSnapshot(cart), [CHEESE])).totalCents).toBe(4990)
    const repriced = restoreCart(cartSnapshot(cart), [{ ...CHEESE, priceCents: 10000 }])
    expect(cartTotals(repriced).totalCents).toBe(3840)
  })
})

describe('restoreCart', () => {
  it('restores a kept cart with the current catalog prices', () => {
    const kept = cartSnapshot(addToCart(addToCart(EMPTY_CART, MILK, 2), BREAD, 0.5))
    const repriced = [{ ...MILK, priceCents: 599 }, BREAD]
    expect(restoreCart(kept, repriced)).toEqual({
      lines: [
        { productId: 'milk', name: MILK.name, unitPriceCents: 599, measureUnit: 'un', quantity: 2 },
        {
          productId: 'bread',
          name: BREAD.name,
          unitPriceCents: 1890,
          measureUnit: 'kg',
          quantity: 0.5,
        },
      ],
      lastProductId: 'bread',
    })
  })

  it('drops lines no longer on sale and malformed data', () => {
    const kept = cartSnapshot(addToCart(EMPTY_CART, MILK, 2))
    expect(restoreCart(kept, [BREAD])).toEqual(EMPTY_CART)
    expect(restoreCart(null, PRODUCTS)).toEqual(EMPTY_CART)
    expect(restoreCart('{', PRODUCTS)).toEqual(EMPTY_CART)
    expect(restoreCart('1', PRODUCTS)).toEqual(EMPTY_CART)
    expect(restoreCart('{"lines":3}', PRODUCTS)).toEqual(EMPTY_CART)
    expect(restoreCart('{"lines":[{"productId":"milk"},null]}', PRODUCTS)).toEqual(EMPTY_CART)
  })
})

describe('nextScanStep', () => {
  const base = {
    results: [],
    highlight: 0,
    hasLines: false,
    hasMethod: false,
    ready: false,
    catalogReady: true,
  }

  it('keeps an unknown code while the catalog is still loading', () => {
    const loading = { ...base, catalogReady: false }
    const expected = {
      kind: 'error',
      text: 'O catálogo ainda está carregando. Bipe de novo em instantes.',
      clear: false,
    }
    expect(
      nextScanStep({ ...loading, resolution: { kind: 'miss', code: '7891000001004' } }),
    ).toEqual(expected)
    expect(
      nextScanStep({ ...loading, resolution: { kind: 'search', term: 'leite', quantity: 1 } }),
    ).toEqual(expected)
  })

  it('finishes on an empty Enter once the sale is ready', () => {
    expect(nextScanStep({ ...base, resolution: null, ready: true })).toEqual({ kind: 'finish' })
  })

  it('asks for the payment when there are items and none is chosen', () => {
    expect(nextScanStep({ ...base, resolution: null, hasLines: true })).toEqual({
      kind: 'error',
      text: 'Escolha a forma de pagamento (F1–F4)',
      clear: false,
    })
  })

  it('does nothing on an empty Enter with an empty cart', () => {
    expect(nextScanStep({ ...base, resolution: null })).toEqual({ kind: 'none' })
    expect(nextScanStep({ ...base, resolution: null, hasLines: true, hasMethod: true })).toEqual({
      kind: 'none',
    })
  })

  it('adds a hit', () => {
    expect(
      nextScanStep({ ...base, resolution: { kind: 'hit', product: MILK, quantity: 2 } }),
    ).toEqual({ kind: 'add', product: MILK, quantity: 2 })
  })

  it('adds the highlighted search result, or the first one', () => {
    const resolution = { kind: 'search', term: 'c', quantity: 3 } as const
    expect(nextScanStep({ ...base, resolution, results: [MILK, COFFEE], highlight: 1 })).toEqual({
      kind: 'add',
      product: COFFEE,
      quantity: 3,
    })
    expect(nextScanStep({ ...base, resolution, results: [MILK], highlight: 4 })).toEqual({
      kind: 'add',
      product: MILK,
      quantity: 3,
    })
  })

  it('explains an empty search, a miss and an invalid read', () => {
    expect(
      nextScanStep({ ...base, resolution: { kind: 'search', term: 'xyz', quantity: 1 } }),
    ).toEqual({ kind: 'error', text: 'Nenhum produto encontrado para “xyz”', clear: false })
    expect(nextScanStep({ ...base, resolution: { kind: 'miss', code: '123' } })).toEqual({
      kind: 'error',
      text: 'Código 123 não está no catálogo desta unidade',
      clear: true,
    })
    expect(nextScanStep({ ...base, resolution: { kind: 'invalid', error: 'x' } })).toEqual({
      kind: 'error',
      text: 'x',
      clear: false,
    })
  })
})

describe('large catalog', () => {
  const big: PosProduct[] = Array.from({ length: 15_000 }, (_, i) => ({
    id: `p${i}`,
    name: `Produto ${i} parafuso sextavado`,
    priceCents: 100 + i,
    measureUnit: 'un' as const,
    sku: `S${i}`,
    gtin14: null,
  }))

  it('finds a product by code and by name quickly in 15 thousand items', () => {
    searchProducts(big, 'warm up')
    const started = performance.now()
    for (let i = 0; i < 20; i++) {
      expect(resolveScan(`S${14_000 + i}`, big, DEFAULT_SCALE_LAYOUT)).toMatchObject({
        kind: 'hit',
      })
      expect(searchProducts(big, `produto 1499${i % 10}`)).not.toHaveLength(0)
    }
    expect((performance.now() - started) / 20).toBeLessThan(50)
  })
})
