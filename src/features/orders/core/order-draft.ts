import {
  computeOrderTotals,
  coverageOf,
  formatPercent,
  parsePercentInput,
  percentDiscountCents,
  type Customer,
  type DiscountMode,
  type MeasureUnit,
  type Order,
  type OrderCoverage,
  type OrderItem,
  type OrderItemKind,
} from '@/domain'
import { formatAmountFromCents, parseBRLInput } from '@cbrl/br/money'

export type DraftCustomer =
  | { mode: 'none' }
  | { mode: 'existing'; customerId: string; name: string; mobile: string }
  | { mode: 'new'; name: string; mobile: string }

export type DraftItem = {
  key: string
  persistedId: string | null
  kind: OrderItemKind
  refId: string
  name: string
  unitPriceCents: number
  startingPriceCents?: number | null
  priceConfirmed?: boolean
  quantity: number
  measureUnit?: MeasureUnit | null
  attributedUserId: string
  autoSeller?: boolean
  coverage: OrderCoverage | null
  commission: OrderItem['commission']
}

export type OrderDraft = {
  customer: DraftCustomer
  items: DraftItem[]
  discount: string
  discountMode: DiscountMode
}

function customerOf(order: Order | null, customer: Customer | null): DraftCustomer {
  if (!order?.customerId || !customer) return { mode: 'none' }
  return { mode: 'existing', customerId: customer.id, name: customer.name, mobile: customer.mobile }
}

export function initialDraft(order: Order | null, customer: Customer | null): OrderDraft {
  return {
    customer: customerOf(order, customer),
    items: (order?.items ?? []).map((item) => ({
      key: item.id,
      persistedId: item.id,
      kind: item.kind,
      refId: item.refId,
      name: item.name,
      unitPriceCents: item.unitPriceCents,
      startingPriceCents: item.startingPriceCents ?? null,
      priceConfirmed: item.priceConfirmed === true,
      quantity: item.quantity,
      measureUnit: item.measureUnit ?? null,
      attributedUserId: item.attributedUserId,
      coverage: coverageOf(item),
      commission: item.commission,
    })),
    ...draftDiscountOf(order),
  }
}

function draftDiscountOf(order: Order | null): Pick<OrderDraft, 'discount' | 'discountMode'> {
  if (order?.discountPercent) {
    return { discount: formatPercent(order.discountPercent), discountMode: 'percent' }
  }
  return {
    discount: order && order.discountCents > 0 ? formatAmountFromCents(order.discountCents) : '',
    discountMode: 'amount',
  }
}

/** @remarks The discount in cents for what the seller typed: an amount as is, a percentage on the subtotal. Empty is no discount; null is an invalid entry. */
export function draftDiscountCents(
  discount: string,
  mode: DiscountMode,
  subtotalCents: number,
): number | null {
  if (discount.trim() === '') return 0
  if (mode === 'amount') return parseBRLInput(discount)
  const percent = parsePercentInput(discount)
  return percent === null ? null : percentDiscountCents(subtotalCents, percent)
}

function discountChange(next: OrderDraft): NonNullable<DraftChanges['discount']> {
  const value = next.discount.trim()
  return value === '' ? { mode: 'amount', value: '0' } : { mode: next.discountMode, value }
}

function discountKey(discount: string, mode: DiscountMode): string {
  if (discount.trim() === '') return 'none'
  if (mode === 'amount') return `amount:${parseBRLInput(discount) ?? discount.trim()}`
  return `percent:${parsePercentInput(discount) ?? discount.trim()}`
}

/** @remarks Lines without a resolved coverage count as sale; a discount that is invalid or above the subtotal is left out (the field shows the error). */
export function draftTotals(draft: OrderDraft): {
  subtotalCents: number
  discountCents: number
  totalCents: number
} {
  const lines = draft.items.map((item) => ({
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    coverage: item.coverage ?? 'sale',
  }))
  const { subtotalCents } = computeOrderTotals(lines, 0)
  const typed = draftDiscountCents(draft.discount, draft.discountMode, subtotalCents) ?? 0
  const discountCents = typed <= subtotalCents ? typed : 0
  return { ...computeOrderTotals(lines, discountCents), discountCents }
}

export function draftHasSaleItem(draft: OrderDraft): boolean {
  return draft.items.some((item) => item.coverage !== 'subscription')
}

function customerChange(
  original: DraftCustomer,
  next: DraftCustomer,
):
  | { mode: 'none' }
  | { mode: 'existing'; customerId: string }
  | { mode: 'new'; name: string; mobile: string }
  | null {
  if (next.mode === 'new') return { mode: 'new', name: next.name, mobile: next.mobile }
  if (next.mode === 'existing') {
    if (original.mode === 'existing' && original.customerId === next.customerId) return null
    return { mode: 'existing', customerId: next.customerId }
  }
  return original.mode === 'none' ? null : { mode: 'none' }
}

export type DraftChanges = {
  customer: ReturnType<typeof customerChange>
  removedItemIds: string[]
  updatedItems: {
    id: string
    attributedUserId?: string
    coverage?: OrderCoverage
    finalPriceCents?: number
    quantity?: number
  }[]
  addedItems: {
    kind: OrderItemKind
    refId: string
    quantity: number
    attributedUserId: string
    displayedPriceCents: number
    finalPriceCents?: number
    coverage?: OrderCoverage
  }[]
  discount: { mode: DiscountMode; value: string } | null
}

function finalPriceChanged(before: DraftItem, after: DraftItem): boolean {
  if (after.priceConfirmed !== true) return false
  return before.priceConfirmed !== true || before.unitPriceCents !== after.unitPriceCents
}

/** @remarks An "a partir de" line still without its final value blocks charging; a plan-covered line never waits. */
export function draftPricePending(draft: OrderDraft): boolean {
  return draft.items.some(
    (item) =>
      item.startingPriceCents !== null &&
      item.startingPriceCents !== undefined &&
      item.priceConfirmed !== true &&
      item.coverage !== 'subscription',
  )
}

function itemChange(
  id: string,
  before: DraftItem,
  after: DraftItem,
): DraftChanges['updatedItems'][number] | null {
  const change: DraftChanges['updatedItems'][number] = { id }
  if (after.attributedUserId !== before.attributedUserId) {
    change.attributedUserId = after.attributedUserId
  }
  if (after.coverage && after.coverage !== before.coverage) change.coverage = after.coverage
  if (finalPriceChanged(before, after)) change.finalPriceCents = after.unitPriceCents
  if (after.quantity !== before.quantity) change.quantity = after.quantity
  return Object.keys(change).length > 1 ? change : null
}

export function draftChanges(original: OrderDraft, next: OrderDraft): DraftChanges {
  const kept = new Map(next.items.filter((i) => i.persistedId).map((i) => [i.persistedId, i]))
  const updatedItems: DraftChanges['updatedItems'] = []
  for (const before of original.items) {
    const after = before.persistedId ? kept.get(before.persistedId) : undefined
    if (!after || !before.persistedId) continue
    const change = itemChange(before.persistedId, before, after)
    if (change) updatedItems.push(change)
  }
  const discountChanged =
    discountKey(original.discount, original.discountMode) !==
    discountKey(next.discount, next.discountMode)
  return {
    customer: customerChange(original.customer, next.customer),
    removedItemIds: original.items
      .map((i) => i.persistedId)
      .filter((id): id is string => id !== null && !kept.has(id)),
    updatedItems,
    addedItems: next.items
      .filter((i) => i.persistedId === null)
      .map((i) => ({
        kind: i.kind,
        refId: i.refId,
        quantity: i.quantity,
        attributedUserId: i.attributedUserId,
        displayedPriceCents: i.unitPriceCents,
        ...(i.priceConfirmed === true ? { finalPriceCents: i.unitPriceCents } : {}),
        ...(i.coverage ? { coverage: i.coverage } : {}),
      })),
    discount: discountChanged ? discountChange(next) : null,
  }
}

export function hasDraftChanges(changes: DraftChanges): boolean {
  return (
    changes.customer !== null ||
    changes.removedItemIds.length > 0 ||
    changes.updatedItems.length > 0 ||
    changes.addedItems.length > 0 ||
    changes.discount !== null
  )
}

export type CoveragePreview = {
  kept: Record<string, OrderCoverage>
  added: OrderCoverage[]
  notices: string[]
  subscription: { remaining: number | null } | null
}

/** @remarks Identifies what plan coverage depends on (customer and lines, not the discount), so a preview is reused only for the draft it was computed for. */
export function previewKey(changes: DraftChanges): string {
  const { discount: _discount, ...rest } = changes
  return JSON.stringify(rest)
}

export function hasPreviewInput(draft: OrderDraft): boolean {
  return draft.items.length > 0
}

export function withPreview(draft: OrderDraft, preview: CoveragePreview | null): OrderDraft {
  if (!preview) return draft
  let added = 0
  return {
    ...draft,
    items: draft.items.map((item) => {
      const coverage = item.persistedId ? preview.kept[item.persistedId] : preview.added[added++]
      return coverage ? { ...item, coverage } : item
    }),
  }
}
