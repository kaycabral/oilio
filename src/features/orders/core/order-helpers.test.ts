import {
  computeItemLineTotal,
  type CatalogProductItem,
  type CatalogServiceItem,
  type Commission,
  type OrderItem,
} from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  canPerformServices,
  lineCommission,
  openStartingPrice,
  orderSellerId,
  parseItemForm,
  parsePaymentMethod,
  pickAttributedUserId,
  recalcAndPatch,
  snapshotCatalogItem,
  validateClosableItems,
  type ParsedItem,
} from './order-helpers'

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

function service(over: Partial<CatalogServiceItem> = {}): CatalogServiceItem {
  return {
    id: 'svc-1',
    orgId: 't1',
    name: 'Corte',
    categoryId: null,
    priceCents: 8000,
    commission: null,
    unitId: 'u1',
    publicVisible: true,
    priceVisibility: 'visible',
    active: true,
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    kind: 'service',
    durationMinutes: 30,
    requiredResources: [],
    ...over,
  }
}

function product(over: Partial<CatalogProductItem> = {}): CatalogProductItem {
  const { durationMinutes: _d, requiredResources: _r, kind: _k, ...base } = service()
  return {
    ...base,
    id: 'prod-1',
    name: 'Pomada',
    priceCents: 3000,
    kind: 'product',
    sku: null,
    unitStock: { u1: 10 },
    gtin14: null,
    ...over,
  }
}

function parsed(over: Partial<ParsedItem> = {}): ParsedItem {
  return {
    kind: 'service',
    refId: 'svc-1',
    quantity: 1,
    attributedUserId: 'user-1',
    displayedPriceCents: null,
    ...over,
  }
}

describe('parseItemForm', () => {
  it('parses a valid service item', () => {
    expect(
      parseItemForm(
        form({ kind: 'service', refId: 'svc-1', quantity: '1', attributedUserId: 'u9' }),
      ),
    ).toEqual({
      kind: 'service',
      refId: 'svc-1',
      quantity: 1,
      attributedUserId: 'u9',
      displayedPriceCents: null,
    })
  })

  it('rejects an invalid kind / missing refId', () => {
    expect(parseItemForm(form({ kind: 'combo', refId: 'x', quantity: '1' }))).toBe(
      'Tipo de item inválido',
    )
    expect(parseItemForm(form({ kind: 'service', quantity: '1' }))).toBe('Serviço é obrigatório')
    expect(parseItemForm(form({ kind: 'product', quantity: '1' }))).toBe('Produto é obrigatório')
  })

  it('rejects invalid quantity (NaN, ≤0, >99999)', () => {
    expect(parseItemForm(form({ kind: 'product', refId: 'p', quantity: 'x' }))).toBe(
      'Quantidade inválida',
    )
    expect(parseItemForm(form({ kind: 'product', refId: 'p', quantity: '0' }))).toBe(
      'Quantidade inválida',
    )
    expect(parseItemForm(form({ kind: 'product', refId: 'p', quantity: '100000' }))).toBe(
      'Quantidade inválida',
    )
  })

  it('forces services to quantity 1', () => {
    expect(parseItemForm(form({ kind: 'service', refId: 's', quantity: '2' }))).toBe(
      'Serviço sempre tem quantidade 1 — adicione outro item se precisar',
    )
  })

  it('keeps a decimal product quantity for the catalog snapshot to validate', () => {
    const r = parseItemForm(form({ kind: 'product', refId: 'p', quantity: '3.9' }))
    expect(typeof r === 'object' && r.quantity).toBe(3.9)
  })

  it('parses an optional displayed price, rejecting a negative/non-integer one', () => {
    const parsed = parseItemForm(
      form({ kind: 'product', refId: 'p', quantity: '1', displayedPriceCents: '4500' }),
    )
    if (typeof parsed === 'string') throw new Error(`expected a parsed item, got: ${parsed}`)
    expect(parsed.displayedPriceCents).toBe(4500)
    expect(
      parseItemForm(
        form({ kind: 'product', refId: 'p', quantity: '1', displayedPriceCents: '-1' }),
      ),
    ).toBe('Preço exibido inválido')
  })
})

describe('snapshotCatalogItem — commission minimum (#174)', () => {
  it('captures the product minimum on the line', () => {
    const snap = snapshotCatalogItem(
      product({ commissionMinTotalCents: 5000 }),
      parsed({ kind: 'product', displayedPriceCents: null }),
      'u1',
    )
    expect(typeof snap === 'object' && snap.commissionMinTotalCents).toBe(5000)
  })

  it('leaves the line without a minimum when the product has none', () => {
    const snap = snapshotCatalogItem(
      product({}),
      parsed({ kind: 'product', displayedPriceCents: null }),
      'u1',
    )
    expect(typeof snap === 'object' && 'commissionMinTotalCents' in snap).toBe(false)
  })
})

describe('snapshotCatalogItem — lawful pricing (CDC art. 30)', () => {
  it('uses the live price when no displayed price was threaded', () => {
    const snap = snapshotCatalogItem(
      service({ priceCents: 8000 }),
      parsed({ displayedPriceCents: null }),
      'u1',
    )
    expect(typeof snap === 'object' && snap.unitPriceCents).toBe(8000)
  })

  it('charges the lower of displayed vs live (never above displayed)', () => {
    const lower = snapshotCatalogItem(
      service({ priceCents: 8000 }),
      parsed({ displayedPriceCents: 5000 }),
      'u1',
    )
    expect(typeof lower === 'object' && lower.unitPriceCents).toBe(5000)
    const dropped = snapshotCatalogItem(
      service({ priceCents: 7000 }),
      parsed({ displayedPriceCents: 9000 }),
      'u1',
    )
    expect(typeof dropped === 'object' && dropped.unitPriceCents).toBe(7000)
  })

  it('keeps what happened at the counter for a sale made offline', () => {
    const charged = snapshotCatalogItem(
      product({ priceCents: 7000 }),
      parsed({ kind: 'product', displayedPriceCents: 9000, soldOffline: true }),
      'u1',
    )
    expect(typeof charged === 'object' && charged.unitPriceCents).toBe(9000)
    const discontinued = snapshotCatalogItem(
      product({ active: false }),
      parsed({ kind: 'product', soldOffline: true }),
      'u1',
    )
    expect(typeof discontinued).toBe('object')
    expect(snapshotCatalogItem(product({ active: false }), parsed({ kind: 'product' }), 'u1')).toBe(
      'Produto descontinuado',
    )
  })

  it('rejects a missing / wrong-kind / discontinued item', () => {
    expect(snapshotCatalogItem(null, parsed({ kind: 'service' }), 'u1')).toBe(
      'Serviço não encontrado',
    )
    expect(snapshotCatalogItem(null, parsed({ kind: 'product' }), 'u1')).toBe(
      'Produto não encontrado',
    )
    expect(snapshotCatalogItem(product(), parsed({ kind: 'service' }), 'u1')).toBe(
      'Item não é um serviço',
    )
    expect(snapshotCatalogItem(service(), parsed({ kind: 'product' }), 'u1')).toBe(
      'Item não é um produto',
    )
    expect(snapshotCatalogItem(service({ active: false }), parsed({ kind: 'service' }), 'u1')).toBe(
      'Serviço descontinuado',
    )
    expect(
      snapshotCatalogItem(service({ archivedAt: 'x' }), parsed({ kind: 'service' }), 'u1'),
    ).toBe('Serviço descontinuado')
  })
})

describe('snapshotCatalogItem — printed price of a scale label', () => {
  const cheese = product({ measureUnit: 'kg', priceCents: 12990 })
  const label = { kind: 'product', quantity: 0.384, labelTotalCents: 4990 } as const

  it('is the line total', () => {
    const snap = snapshotCatalogItem(cheese, parsed({ ...label, displayedPriceCents: 12990 }), 'u1')
    expect(typeof snap === 'object' && computeItemLineTotal(snap)).toBe(4990)
  })

  it('gives way to the lower price when the product got cheaper', () => {
    const cheaper = product({ measureUnit: 'kg', priceCents: 10000 })
    const snap = snapshotCatalogItem(
      cheaper,
      parsed({ ...label, displayedPriceCents: 12990 }),
      'u1',
    )
    expect(typeof snap === 'object' && computeItemLineTotal(snap)).toBe(3840)
  })

  it('is refused when it does not match the weight', () => {
    const wrong = parsed({ ...label, labelTotalCents: 100, displayedPriceCents: 12990 })
    expect(snapshotCatalogItem(cheese, wrong, 'u1')).toBe(
      'O preço da etiqueta não confere com o peso',
    )
  })
})

describe('snapshotCatalogItem — quantity and measure unit', () => {
  it('accepts a fractional quantity for a fractional unit and snapshots the unit', () => {
    const snap = snapshotCatalogItem(
      product({ measureUnit: 'm3' }),
      parsed({ kind: 'product', quantity: 2.5 }),
      'u1',
    )
    expect(typeof snap === 'object' && snap.quantity).toBe(2.5)
    expect(typeof snap === 'object' && snap.measureUnit).toBe('m3')
  })

  it('treats a product without unit as whole units', () => {
    expect(snapshotCatalogItem(product(), parsed({ kind: 'product', quantity: 1.5 }), 'u1')).toBe(
      'Quantidade inválida',
    )
    const snap = snapshotCatalogItem(product(), parsed({ kind: 'product', quantity: 1500 }), 'u1')
    expect(typeof snap === 'object' && snap.quantity).toBe(1500)
    expect(typeof snap === 'object' && snap.measureUnit).toBe('un')
  })

  it('rejects a fraction for a whole unit other than un', () => {
    expect(
      snapshotCatalogItem(
        product({ measureUnit: 'sc' }),
        parsed({ kind: 'product', quantity: 2.5 }),
        'u1',
      ),
    ).toBe('Quantidade inválida para a unidade do produto')
  })

  it('keeps services at quantity 1 without a unit', () => {
    const snap = snapshotCatalogItem(service(), parsed({ kind: 'service', quantity: 1 }), 'u1')
    expect(typeof snap === 'object' && snap.quantity).toBe(1)
    expect(typeof snap === 'object' && 'measureUnit' in snap).toBe(false)
    expect(snapshotCatalogItem(service(), parsed({ kind: 'service', quantity: 2 }), 'u1')).toBe(
      'Serviço sempre tem quantidade 1 — adicione outro item se precisar',
    )
  })
})

describe('recalcAndPatch', () => {
  it('recomputes subtotal/total from items + discount', () => {
    const items: OrderItem[] = [
      { ...baseItem(), unitPriceCents: 5000, quantity: 2 },
      { ...baseItem(), id: 'i2', unitPriceCents: 3000, quantity: 1 },
    ]
    const patch = recalcAndPatch(items, 1000)
    expect(patch.subtotalCents).toBe(13000)
    expect(patch.totalCents).toBe(12000)
    expect(patch.discountCents).toBe(1000)
    expect(patch.items).toBe(items)
  })
})

describe('parsePaymentMethod', () => {
  it('accepts known methods, rejects garbage', () => {
    expect(parsePaymentMethod('cash')).toBe('cash')
    expect(parsePaymentMethod('bitcoin')).toBeNull()
    expect(parsePaymentMethod('')).toBeNull()
  })
})

describe('validateClosableItems', () => {
  it('rejects an empty cart', () => {
    expect(validateClosableItems([])).toBe('Venda vazia — adicione pelo menos um item')
  })

  it('rejects an item without an attributed member', () => {
    expect(validateClosableItems([{ ...baseItem(), name: 'Corte', attributedUserId: '' }])).toBe(
      'Item "Corte" sem membro atribuído',
    )
  })

  it('accepts a cart where every item has a member', () => {
    expect(validateClosableItems([baseItem(), { ...baseItem(), id: 'i2' }])).toBeNull()
  })

  it('refuses to charge a "a partir de" line still without its final value', () => {
    const pending = { ...baseItem(), name: 'Polimento', startingPriceCents: 1000 }
    expect(validateClosableItems([{ ...pending, priceConfirmed: false }])).toBe(
      'Informe o valor final de "Polimento" antes de cobrar',
    )
    expect(validateClosableItems([{ ...pending, priceConfirmed: true }])).toBeNull()
    expect(validateClosableItems([{ ...pending, coverage: 'subscription' }])).toBeNull()
  })
})

describe('snapshotCatalogItem with a starting price (#173)', () => {
  const fromService = service({ priceCents: 20000, priceVisibility: 'starting_at' })

  it('opens the line at the minimum, waiting for the final value', () => {
    const line = snapshotCatalogItem(fromService, parsed({ displayedPriceCents: 20000 }), 'u1')
    expect(line).toMatchObject({
      unitPriceCents: 20000,
      startingPriceCents: 20000,
      priceConfirmed: false,
    })
  })

  it('snapshots a final value at or above the minimum', () => {
    const line = snapshotCatalogItem(fromService, parsed({ finalPriceCents: 32000 }), 'u1')
    expect(line).toMatchObject({
      unitPriceCents: 32000,
      startingPriceCents: 20000,
      priceConfirmed: true,
    })
  })

  it('refuses a final value below the minimum', () => {
    expect(snapshotCatalogItem(fromService, parsed({ finalPriceCents: 19000 }), 'u1')).toBe(
      'O valor final não pode ser menor que o preço "a partir de"',
    )
  })

  it('leaves a fixed-price line without a starting price', () => {
    const line = snapshotCatalogItem(service(), parsed({ finalPriceCents: 1 }), 'u1')
    expect(line).not.toHaveProperty('startingPriceCents')
  })
})

function baseItem(): OrderItem {
  return {
    id: 'i1',
    kind: 'product',
    refId: 'p1',
    name: 'Item',
    quantity: 1,
    unitPriceCents: 1000,
    commission: null,
    attributedUserId: 'user-1',
  }
}

describe('canPerformServices (#361)', () => {
  it('lets the owner perform services without a professional profile', () => {
    expect(canPerformServices('owner', undefined)).toBe(true)
  })

  it('requires an operational profile from everyone else', () => {
    expect(canPerformServices('member_operator', 'operational')).toBe(true)
    expect(canPerformServices('member_operator', 'incomplete')).toBe(false)
    expect(canPerformServices('manager', undefined)).toBe(false)
  })
})

describe('pickAttributedUserId', () => {
  const candidates = [{ userId: 'a' }, { userId: 'b' }]

  it('keeps the preferred member when eligible', () => {
    expect(pickAttributedUserId(candidates, 'b')).toBe('b')
  })

  it('falls back to the first candidate, or none', () => {
    expect(pickAttributedUserId(candidates, 'z')).toBe('a')
    expect(pickAttributedUserId([], 'z')).toBe('')
  })
})

describe('openStartingPrice', () => {
  it('opens a "a partir de" service waiting for its final value', () => {
    expect(openStartingPrice(service({ priceVisibility: 'starting_at' }), 15000)).toEqual({
      startingPriceCents: 15000,
      priceConfirmed: false,
    })
  })

  it('adds nothing to a fixed-price service', () => {
    expect(openStartingPrice(service(), 15000)).toEqual({})
  })
})

describe('lineCommission (#158)', () => {
  const line = {
    persistedId: 'i1',
    kind: 'service' as const,
    refId: 'svc',
    attributedUserId: 'lead',
    commission: { kind: 'percentage' as const, value: 40 },
    quantity: 1,
    unitPriceCents: 5000,
  }
  const own = [
    { userId: 'lead', serviceId: 'svc', commission: { kind: 'percentage' as const, value: 60 } },
  ]

  it('an open line shows the rule the close will apply', () => {
    expect(lineCommission(line, own, [])).toEqual({
      rule: { kind: 'percentage', value: 60 },
      source: 'member',
    })
    expect(lineCommission(line, [], [])?.source).toBe('item')
  })

  it('a closed line shows what was accrued', () => {
    const accrued = [
      { orderItemId: 'i1', commissionKind: 'fixed', commissionValue: 1200 },
    ] as const satisfies readonly Pick<
      Commission,
      'orderItemId' | 'commissionKind' | 'commissionValue'
    >[]
    expect(lineCommission(line, own, accrued)?.rule).toEqual({ kind: 'fixed', value: 1200 })
  })

  it('an open product line below its minimum shows no commission (#174)', () => {
    const product = { ...line, kind: 'product' as const, quantity: 2, unitPriceCents: 2000 }
    expect(lineCommission({ ...product, commissionMinTotalCents: 5000 }, [], [])).toBeNull()
    expect(lineCommission({ ...product, commissionMinTotalCents: 4000 }, [], [])?.rule).toEqual({
      kind: 'percentage',
      value: 40,
    })
  })
})

describe('orderSellerId', () => {
  it('is who performs the service of the sale', () => {
    const items = [
      { kind: 'product' as const, attributedUserId: 'desk' },
      { kind: 'service' as const, attributedUserId: 'barber' },
    ]
    expect(orderSellerId(items)).toBe('barber')
  })

  it('is who sold the first item without a service, and none without items', () => {
    expect(orderSellerId([{ kind: 'product', attributedUserId: 'desk' }])).toBe('desk')
    expect(orderSellerId([])).toBeNull()
  })
})
