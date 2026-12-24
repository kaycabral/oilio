import { describe, expect, it } from 'vitest'
import {
  attributionFieldLabel,
  attributionLabel,
  buildCatalogOptions,
  clampQuantity,
  statusLine,
  typedQuantity,
} from './order-detail-format'

describe('attributionLabel', () => {
  it('labels a service line "Executor" and a product line "Vendedor"', () => {
    expect(attributionLabel('service')).toBe('Executor')
    expect(attributionLabel('product')).toBe('Vendedor')
  })
})

describe('attributionFieldLabel', () => {
  it('follows the picked or last added kind', () => {
    expect(attributionFieldLabel('product', ['service', 'product'])).toBe('Vendedor')
  })

  it('falls back to the only kind the catalog sells, else a neutral label', () => {
    expect(attributionFieldLabel(null, ['product', 'product'])).toBe('Vendedor')
    expect(attributionFieldLabel(null, ['service'])).toBe('Executor')
    expect(attributionFieldLabel(null, ['service', 'product'])).toBe('Profissional')
    expect(attributionFieldLabel(null, [])).toBe('Profissional')
  })
})

describe('statusLine', () => {
  it('reports an open order with its creation time', () => {
    expect(
      statusLine({
        status: 'open',
        createdAt: '2026-06-15T13:00:00.000Z',
        updatedAt: '2026-06-15T13:00:00.000Z',
        closedAt: null,
        paymentMethod: null,
      }),
    ).toMatch(/^Aberta em /)
  })

  it('reports a cancelled order with its update time', () => {
    expect(
      statusLine({
        status: 'cancelled',
        createdAt: '2026-06-15T13:00:00.000Z',
        updatedAt: '2026-06-16T13:00:00.000Z',
        closedAt: null,
        paymentMethod: null,
      }),
    ).toMatch(/^Cancelada em /)
  })

  it('reports a closed order with its payment label', () => {
    expect(
      statusLine({
        status: 'closed',
        createdAt: '2026-06-15T13:00:00.000Z',
        updatedAt: '2026-06-15T13:00:00.000Z',
        closedAt: '2026-06-15T14:00:00.000Z',
        paymentMethod: 'pix',
      }),
    ).toContain('· PIX')
  })

  it('falls back to em-dash when a closed order has no payment method', () => {
    const line = statusLine({
      status: 'closed',
      createdAt: '2026-06-15T13:00:00.000Z',
      updatedAt: '2026-06-15T13:00:00.000Z',
      closedAt: null,
      paymentMethod: null,
    })
    expect(line).toContain('Fechada em — · —')
  })
})

describe('buildCatalogOptions', () => {
  it('merges services + products and sorts by name (pt-BR)', () => {
    const options = buildCatalogOptions(
      [
        { id: 's1', name: 'Corte', priceCents: 8000, priceVisibility: 'visible' },
        { id: 's2', name: 'Polimento', priceCents: 20000, priceVisibility: 'starting_at' },
      ],
      [
        {
          id: 'p1',
          name: 'Ácido',
          priceCents: 3000,
          sku: 'ACD-1',
          gtin14: '07891234567890',
          measureUnit: 'kg',
        },
      ],
    )
    expect(options.map((o) => o.name)).toEqual(['Ácido', 'Corte', 'Polimento'])
    expect(options[0]).toEqual({
      id: 'p1',
      name: 'Ácido',
      priceCents: 3000,
      startingPrice: false,
      kind: 'product',
      code: 'ACD-1',
      barcode: '07891234567890',
      measureUnit: 'kg',
    })
    expect(options[1]?.code).toBeNull()
    expect(options[1]?.measureUnit).toBe('un')
    expect(options[1]?.startingPrice).toBe(false)
    expect(options[2]?.startingPrice).toBe(true)
  })
})

describe('clampQuantity', () => {
  it('locks a service line to qty 1', () => {
    expect(clampQuantity(5, true, 'un')).toBe(1)
  })

  it('clamps a whole-unit product line to whole numbers in [1, 99999]', () => {
    expect(clampQuantity(0, false, 'un')).toBe(1)
    expect(clampQuantity(-3, false, 'un')).toBe(1)
    expect(clampQuantity(50, false, 'un')).toBe(50)
    expect(clampQuantity(1500, false, 'un')).toBe(1500)
    expect(clampQuantity(2.6, false, 'un')).toBe(3)
    expect(clampQuantity(200000, false, 'un')).toBe(99999)
  })

  it('keeps up to three decimals for a fractional unit', () => {
    expect(clampQuantity(2.5, false, 'm3')).toBe(2.5)
    expect(clampQuantity(0.1234, false, 'kg')).toBe(0.123)
    expect(clampQuantity(0, false, 'kg')).toBe(0.001)
  })

  it('falls back to 1 for a non-finite input', () => {
    expect(clampQuantity(Number.NaN, false, 'kg')).toBe(1)
  })
})

describe('typedQuantity', () => {
  it('reads comma decimals for fractional units and whole numbers otherwise', () => {
    expect(typedQuantity('1,25', 'kg')).toBe(1.25)
    expect(typedQuantity('3,6', 'un')).toBe(4)
    expect(typedQuantity('0', 'un')).toBe(0)
    expect(typedQuantity('abc', 'un')).toBeNull()
    expect(typedQuantity('-2', 'un')).toBeNull()
  })
})
