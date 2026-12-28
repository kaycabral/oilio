import type { Customer, Order, OrderItem } from '@/domain'
import { withLineTotal } from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  draftChanges,
  draftDiscountCents,
  draftHasSaleItem,
  draftPricePending,
  draftTotals,
  hasDraftChanges,
  hasPreviewInput,
  initialDraft,
  previewKey,
  withPreview,
  withSaleSeller,
  type DraftItem,
  type OrderDraft,
} from './order-draft'

function item(overrides: Partial<OrderItem> = {}): OrderItem {
  return withLineTotal({
    id: 'i1',
    refId: 'svc-corte',
    name: 'Corte',
    kind: 'service',
    quantity: 1,
    unitPriceCents: 5000,
    commission: null,
    attributedUserId: 'u1',
    ...overrides,
  })
}

function order(
  items: OrderItem[],
  overrides: Partial<Pick<Order, 'customerId' | 'discountCents' | 'discountPercent'>> = {},
): Order {
  return {
    id: 'o1',
    orgId: 'org',
    unitId: 'unit',
    customerId: null,
    appointmentId: null,
    status: 'open',
    items,
    discountCents: 0,
    closedAt: null,
    paymentMethod: null,
    subtotalCents: 0,
    totalCents: 0,
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    ...overrides,
  }
}

const customer: Customer = {
  id: 'c1',
  orgId: 'org',
  userId: 'cu1',
  name: 'Ana',
  mobile: '11999990000',
  birthDate: null,
  avatarUrl: null,
  hasAccount: false,
  archivedAt: null,
  deactivatedAt: null,
  acquisition: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
}

function newLine(overrides: Partial<DraftItem> = {}): DraftItem {
  return {
    key: 'new-1',
    persistedId: null,
    kind: 'product',
    refId: 'prd-pomada',
    name: 'Pomada',
    unitPriceCents: 3000,
    quantity: 2,
    attributedUserId: 'u2',
    coverage: null,
    commission: null,
    ...overrides,
  }
}

describe('initialDraft', () => {
  it('starts empty for a new sale', () => {
    expect(initialDraft(null, null, 'me')).toEqual({
      customer: { mode: 'none' },
      items: [],
      sellerUserId: 'me',
      discount: '',
      discountMode: 'amount',
    })
  })

  it('mirrors a saved sale with customer, coverage and discount', () => {
    const draft = initialDraft(
      order([item({ coverage: 'subscription' })], { customerId: 'c1', discountCents: 1000 }),
      customer,
      'me',
    )
    expect(draft.customer).toEqual({
      mode: 'existing',
      customerId: 'c1',
      name: 'Ana',
      mobile: '11999990000',
    })
    expect(draft.items[0]).toMatchObject({ persistedId: 'i1', coverage: 'subscription' })
    expect(draft.discount).toBe('10,00')
    expect(draft.discountMode).toBe('amount')
  })

  it('restores a percentage discount as typed', () => {
    const draft = initialDraft(
      order([item()], { discountCents: 450, discountPercent: 7.5 }),
      null,
      'me',
    )
    expect(draft.discount).toBe('7,5')
    expect(draft.discountMode).toBe('percent')
  })

  it('treats a removed customer as none', () => {
    expect(initialDraft(order([], { customerId: 'gone' }), null, 'me').customer).toEqual({
      mode: 'none',
    })
  })
})

describe('draftTotals', () => {
  it('skips plan-covered lines and applies the discount', () => {
    const draft: OrderDraft = {
      customer: { mode: 'none' },
      sellerUserId: 'u1',
      items: [
        ...initialDraft(order([item({ coverage: 'subscription' })]), null, 'me').items,
        newLine(),
      ],
      discount: '10',
      discountMode: 'amount',
    }
    expect(draftTotals(draft)).toEqual({
      subtotalCents: 6000,
      discountCents: 1000,
      totalCents: 5000,
    })
    expect(draftHasSaleItem(draft)).toBe(true)
  })

  it('leaves out a discount above the subtotal', () => {
    const draft: OrderDraft = {
      customer: { mode: 'none' },
      sellerUserId: 'u1',
      items: [newLine()],
      discount: '99',
      discountMode: 'amount',
    }
    expect(draftTotals(draft)).toEqual({ subtotalCents: 6000, discountCents: 0, totalCents: 6000 })
  })

  it('applies a percentage to the current subtotal', () => {
    const draft: OrderDraft = {
      customer: { mode: 'none' },
      sellerUserId: 'u1',
      items: [newLine()],
      discount: '10',
      discountMode: 'percent',
    }
    expect(draftTotals(draft)).toEqual({
      subtotalCents: 6000,
      discountCents: 600,
      totalCents: 5400,
    })
    const more = { ...draft, items: [newLine(), newLine({ key: 'n2' })] }
    expect(draftTotals(more).discountCents).toBe(1200)
  })

  it('reads an invalid discount as zero', () => {
    expect(draftDiscountCents('abc', 'amount', 6000)).toBeNull()
    expect(draftDiscountCents('  ', 'amount', 6000)).toBe(0)
    expect(draftDiscountCents('150', 'percent', 6000)).toBeNull()
    expect(draftDiscountCents('12,5', 'percent', 6000)).toBe(750)
    const draft: OrderDraft = {
      customer: { mode: 'none' },
      sellerUserId: 'u1',
      items: [newLine()],
      discount: 'abc',
      discountMode: 'amount',
    }
    expect(draftTotals(draft).totalCents).toBe(6000)
  })
})

describe('draftChanges', () => {
  const saved = order([item(), item({ id: 'i2', refId: 'prd-x', kind: 'product' })])
  const original = initialDraft(saved, null, 'me')

  it('reports nothing for an untouched draft', () => {
    expect(hasDraftChanges(draftChanges(original, original))).toBe(false)
  })

  it('collects removals, edits, additions, customer and discount', () => {
    const next: OrderDraft = {
      customer: { mode: 'existing', customerId: 'c1', name: 'Ana', mobile: '1' },
      sellerUserId: 'u1',
      items: [{ ...original.items[0]!, coverage: 'subscription' }, newLine()],
      discount: '5,00',
      discountMode: 'amount',
    }
    const changes = draftChanges(original, next)
    expect(changes).toEqual({
      customer: { mode: 'existing', customerId: 'c1' },
      removedItemIds: ['i2'],
      updatedItems: [{ id: 'i1', coverage: 'subscription' }],
      addedItems: [
        {
          kind: 'product',
          refId: 'prd-pomada',
          quantity: 2,
          displayedPriceCents: 3000,
        },
      ],
      sellerUserId: 'u1',
      discount: { mode: 'amount', value: '5,00' },
    })
    expect(hasDraftChanges(changes)).toBe(true)
  })

  it('unlinks the customer and clears the discount', () => {
    const withCustomer = initialDraft(
      order([], { customerId: 'c1', discountCents: 500 }),
      customer,
      'me',
    )
    const changes = draftChanges(withCustomer, {
      ...withCustomer,
      customer: { mode: 'none' },
      discount: '',
    })
    expect(changes.customer).toEqual({ mode: 'none' })
    expect(changes.discount).toEqual({ mode: 'amount', value: '0' })
  })

  it('reports a switch to a percentage, but not a reformatted same value', () => {
    const base = initialDraft(order([item()], { discountCents: 1000 }), null, 'me')
    expect(draftChanges(base, { ...base, discount: '10' }).discount).toBeNull()
    expect(
      draftChanges(base, { ...base, discount: '10', discountMode: 'percent' }).discount,
    ).toEqual({ mode: 'percent', value: '10' })
  })

  it('keeps the same customer and registers a new one', () => {
    const withCustomer = initialDraft(order([], { customerId: 'c1' }), customer, 'me')
    expect(draftChanges(withCustomer, withCustomer).customer).toBeNull()
    expect(
      draftChanges(withCustomer, {
        ...withCustomer,
        customer: { mode: 'new', name: 'Bia', mobile: '11988887777' },
      }).customer,
    ).toEqual({ mode: 'new', name: 'Bia', mobile: '11988887777' })
  })
})

describe('coverage preview', () => {
  const saved = initialDraft(order([item()]), null, 'me')
  const draft: OrderDraft = { ...saved, items: [...saved.items, newLine()] }

  it('applies kept and added coverage in line order', () => {
    const shown = withPreview(draft, {
      kept: { i1: 'subscription' },
      added: ['subscription'],
      notices: [],
      subscription: { remaining: 2 },
    })
    expect(shown.items.map((i) => i.coverage)).toEqual(['subscription', 'subscription'])
    expect(withPreview(draft, null)).toBe(draft)
  })

  it('keys on customer and lines, not the discount', () => {
    const changes = draftChanges(saved, draft)
    expect(previewKey(changes)).toBe(
      previewKey({ ...changes, discount: { mode: 'percent', value: '5' } }),
    )
    expect(previewKey(changes)).not.toBe(previewKey(draftChanges(saved, saved)))
    expect(hasPreviewInput(draft)).toBe(true)
    expect(hasPreviewInput({ ...draft, items: [] })).toBe(false)
  })

  it('sends a chosen coverage for a new line', () => {
    const added = draftChanges(saved, {
      ...saved,
      items: [...saved.items, newLine({ coverage: 'sale' })],
    }).addedItems
    expect(added[0]).toMatchObject({ coverage: 'sale' })
  })
})

describe('"a partir de" lines (#173)', () => {
  const saved = order([
    item({ startingPriceCents: 20000, priceConfirmed: false, unitPriceCents: 20000 }),
  ])
  const original = initialDraft(saved, null, 'me')

  it('loads the starting price and waits for the final value', () => {
    expect(original.items[0]).toMatchObject({ startingPriceCents: 20000, priceConfirmed: false })
    expect(draftPricePending(original)).toBe(true)
  })

  it('saves a new quantity of a kept line', () => {
    const next: OrderDraft = {
      ...original,
      items: [{ ...original.items[0]!, quantity: 3 }],
    }
    expect(draftChanges(original, next).updatedItems).toEqual([{ id: 'i1', quantity: 3 }])
  })

  it('saves the final value once it is confirmed', () => {
    const next: OrderDraft = {
      ...original,
      items: [{ ...original.items[0]!, unitPriceCents: 32000, priceConfirmed: true }],
    }
    expect(draftPricePending(next)).toBe(false)
    expect(draftChanges(original, next).updatedItems).toEqual([
      { id: 'i1', finalPriceCents: 32000 },
    ])
  })

  it('sends nothing while the value is still unconfirmed', () => {
    const next: OrderDraft = {
      ...original,
      items: [{ ...original.items[0]!, unitPriceCents: 25000, priceConfirmed: false }],
    }
    expect(draftChanges(original, next).updatedItems).toEqual([])
  })

  it('never waits on a line covered by a plan', () => {
    const next: OrderDraft = {
      ...original,
      items: [{ ...original.items[0]!, coverage: 'subscription' }],
    }
    expect(draftPricePending(next)).toBe(false)
  })

  it('adds a new line with its confirmed final value', () => {
    const next: OrderDraft = {
      ...original,
      items: [
        ...original.items,
        newLine({ startingPriceCents: 20000, unitPriceCents: 30000, priceConfirmed: true }),
      ],
    }
    expect(draftChanges(original, next).addedItems[0]).toMatchObject({
      displayedPriceCents: 30000,
      finalPriceCents: 30000,
    })
  })
})

describe('withSaleSeller (#487)', () => {
  const candidates = {
    service: [{ userId: 'barber' }],
    any: [{ userId: 'desk' }, { userId: 'barber' }],
  }

  it('gives every new line the one seller of the sale', () => {
    const draft = { ...initialDraft(null, null, 'desk'), items: [newLine(), newLine()] }
    const sold = withSaleSeller(draft, 'desk', candidates)
    expect(sold.sellerUserId).toBe('desk')
    expect(sold.items.map((i) => i.attributedUserId)).toEqual(['desk', 'desk'])
    expect(draftChanges(initialDraft(null, null, 'desk'), sold).sellerUserId).toBe('desk')
  })

  it('moves to who performs services once the sale has one', () => {
    const draft = {
      ...initialDraft(null, null, 'desk'),
      items: [newLine(), newLine({ key: 'new-2', kind: 'service' })],
    }
    const sold = withSaleSeller(draft, 'desk', candidates)
    expect(sold.sellerUserId).toBe('barber')
    expect(sold.items.every((i) => i.attributedUserId === 'barber')).toBe(true)
  })

  it('keeps the lines of an older sale as saved until the seller changes', () => {
    const saved = initialDraft(
      order([item(), item({ id: 'i2', kind: 'product', attributedUserId: 'desk' })]),
      null,
      'desk',
    )
    const wide = { service: [{ userId: 'u1' }, { userId: 'barber' }], any: candidates.any }
    const untouched = withSaleSeller(saved, 'u1', wide)
    expect(untouched.items.map((i) => i.attributedUserId)).toEqual(['u1', 'desk'])
    expect(hasDraftChanges(draftChanges(saved, untouched))).toBe(false)
    const changed = withSaleSeller({ ...saved, sellerUserId: 'barber' }, 'u1', wide)
    expect(changed.items.map((i) => i.attributedUserId)).toEqual(['barber', 'barber'])
    expect(draftChanges(saved, changed).sellerUserId).toBe('barber')
  })

  it('sends no seller when no one can take the sale', () => {
    const draft = { ...initialDraft(null, null, 'desk'), items: [newLine({ kind: 'service' })] }
    const sold = withSaleSeller(draft, 'desk', { service: [], any: candidates.any })
    expect(draftChanges(initialDraft(null, null, 'desk'), sold).sellerUserId).toBeNull()
  })
})
