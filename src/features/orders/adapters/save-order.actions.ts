'use server'

import {
  computeOrderTotals,
  coverageOf,
  DISCOUNT_MODES,
  MAX_ITEM_QUANTITY,
  measureUnitOf,
  ORDER_COVERAGES,
  parsePercentInput,
  percentDiscountCents,
  withFinalPrice,
  withLineTotal,
  type Membership,
  type Order,
  type OrderCoverage,
  type OrderItem,
} from '@/domain'
import { loadSubscriptionCoverage } from '@/features/orders/adapters/load-order-detail'
import { coverageDenialMessage } from '@/features/orders/core/coverage-result'
import { clampQuantity } from '@/features/orders/core/order-detail-format'
import { orderSellerId, snapshotCatalogItem } from '@/features/orders/core/order-helpers'
import { getCatalogItemById } from '@/shared/db/catalog-item-read'
import { newId } from '@/shared/db/new-id'
import { track } from '@/shared/lib/track'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { listCustomerIdsInUnit } from '@/shared/org/customer-read'
import { requireOrgCtx } from '@/shared/org/membership'
import { parseBRLInput } from '@cbrl/br/money'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import {
  assertMemberCanOperate,
  denyIfCannotAttributeTo,
  denyIfNotOwnOrder,
  genItemId,
  insertOrder,
  loadOpenOrder,
  ORDER_CHANGED,
  patchOpenOrder,
  resolveAssignedCustomerId,
  resolveItemCoverageSubscription,
} from './order-write-helpers'

const SaveOrderInput = z.object({
  orderId: z.string().min(1).nullable(),
  customer: z
    .discriminatedUnion('mode', [
      z.object({ mode: z.literal('none') }),
      z.object({ mode: z.literal('existing'), customerId: z.string().min(1) }),
      z.object({ mode: z.literal('new'), name: z.string(), mobile: z.string() }),
    ])
    .nullable(),
  removedItemIds: z.array(z.string().min(1)),
  updatedItems: z.array(
    z.object({
      id: z.string().min(1),
      coverage: z.enum(ORDER_COVERAGES).optional(),
      finalPriceCents: z.number().int().min(0).optional(),
      quantity: z.number().positive().max(MAX_ITEM_QUANTITY).optional(),
    }),
  ),
  addedItems: z.array(
    z.object({
      kind: z.enum(['service', 'product']),
      refId: z.string().min(1),
      quantity: z.number().positive().max(MAX_ITEM_QUANTITY),
      displayedPriceCents: z.number().int().min(0),
      labelTotalCents: z.number().int().positive().optional(),
      finalPriceCents: z.number().int().min(0).optional(),
      coverage: z.enum(ORDER_COVERAGES).optional(),
      soldOffline: z.boolean().optional(),
    }),
  ),
  sellerUserId: z.string().min(1).nullable().optional(),
  discount: z.object({ mode: z.enum(DISCOUNT_MODES), value: z.string() }).nullable(),
})

export type SaveOrderInput = z.infer<typeof SaveOrderInput>

export type SaveOrderResult =
  { ok: true; orderId: string; notices: string[] } | { ok: false; error: string }

type Ctx = { orgId: string; uid: string; membership: Membership }
type Fail = { error: string }

function isFail(value: unknown): value is Fail {
  return typeof value === 'object' && value !== null && 'error' in value
}

async function baseOrder(ctx: Ctx, orderId: string | null): Promise<Order | Fail> {
  if (orderId) {
    const loaded = await loadOpenOrder(ctx.orgId, orderId)
    if (typeof loaded === 'string') return { error: loaded }
    const denied = denyIfNotOwnOrder(ctx.membership, loaded.order.items)
    if (denied) return { error: denied.error }
    return loaded.order
  }
  const { activeUnitId } = await resolveActiveUnit(ctx.membership)
  if (!activeUnitId) return { error: 'Nenhuma unidade ativa — crie uma unidade antes de vender' }
  const now = new Date().toISOString()
  return {
    id: newId(),
    orgId: ctx.orgId,
    unitId: activeUnitId,
    customerId: null,
    appointmentId: null,
    status: 'open',
    items: [],
    discountCents: 0,
    closedAt: null,
    paymentMethod: null,
    subtotalCents: 0,
    totalCents: 0,
    createdAt: now,
    updatedAt: now,
  }
}

async function resolveCustomer(
  ctx: Ctx,
  order: Order,
  customer: SaveOrderInput['customer'],
): Promise<string | null | Fail> {
  if (!customer) return order.customerId
  const resolved = await resolveAssignedCustomerId(
    ctx.orgId,
    ctx.membership,
    customer.mode === 'new'
      ? { mode: 'new', newCustomer: { name: customer.name.trim(), mobile: customer.mobile.trim() } }
      : customer,
  )
  if ('error' in resolved) return resolved
  if (
    customer.mode === 'existing' &&
    resolved.customerId &&
    !(await listCustomerIdsInUnit(ctx.orgId, order.unitId)).has(resolved.customerId)
  ) {
    return { error: 'Cliente não encontrado nesta unidade' }
  }
  return resolved.customerId
}

async function checkAttribution(
  ctx: Ctx,
  order: Order,
  attributedUserId: string,
  kind: OrderItem['kind'],
): Promise<Fail | null> {
  const denied = denyIfCannotAttributeTo(ctx.membership, attributedUserId)
  if (denied) return { error: denied.error }
  const operateError = await assertMemberCanOperate({
    orgId: ctx.orgId,
    attributedUserId,
    kind,
    orderUnitId: order.unitId,
  })
  return operateError ? { error: operateError } : null
}

/** @remarks A scale label's price belongs to the weight it was printed for, so another quantity goes back to quantity times price. */
function withQuantity(item: OrderItem, quantity: number): OrderItem {
  if (quantity === item.quantity) return item
  const { labelTotalCents: _label, ...weighed } = item
  return withLineTotal({ ...weighed, quantity })
}

function updatedItem(
  item: OrderItem,
  update: SaveOrderInput['updatedItems'][number] | undefined,
): OrderItem | Fail {
  let next = item
  if (update?.quantity !== undefined && item.kind === 'product') {
    next = withQuantity(next, clampQuantity(update.quantity, false, measureUnitOf(item)))
  }
  if (update?.finalPriceCents === undefined) return next
  const priced = withFinalPrice(next, update.finalPriceCents)
  return typeof priced === 'string' ? { error: priced } : priced
}

function keptItems(order: Order, input: SaveOrderInput): OrderItem[] | Fail {
  const removed = new Set(input.removedItemIds)
  const updates = new Map(input.updatedItems.map((u) => [u.id, u]))
  const items: OrderItem[] = []
  for (const item of order.items) {
    if (removed.has(item.id)) continue
    const next = updatedItem(item, updates.get(item.id))
    if (isFail(next)) return next
    items.push(next)
  }
  const unknown = [...removed, ...updates.keys()].some(
    (id) => !order.items.some((item) => item.id === id),
  )
  return unknown ? { error: 'Item não encontrado' } : items
}

async function newItems(
  ctx: Ctx,
  order: Order,
  added: SaveOrderInput['addedItems'],
  sellerUserId: string,
): Promise<OrderItem[] | Fail> {
  const items: OrderItem[] = []
  for (const parsed of added) {
    const catalogItem = await getCatalogItemById(ctx.orgId, parsed.refId)
    const base = snapshotCatalogItem(
      catalogItem,
      { ...parsed, attributedUserId: sellerUserId },
      order.unitId,
    )
    if (typeof base === 'string') return { error: base }
    items.push({ id: genItemId(), ...base })
  }
  return items
}

type Coverage = { items: OrderItem[]; notices: string[]; autoset: OrderItem[] }

type Wanted = OrderCoverage | 'auto' | undefined

function wantedCoverage(
  item: OrderItem,
  input: SaveOrderInput,
  added: Map<string, SaveOrderInput['addedItems'][number]['coverage']>,
): Wanted {
  if (added.has(item.id)) return added.get(item.id) ?? 'auto'
  const update = input.updatedItems.find((u) => u.id === item.id)
  if (update?.coverage) return update.coverage
  if (input.customer !== null) return 'auto'
  const recheck = update?.quantity !== undefined && coverageOf(item) === 'subscription'
  return recheck ? 'subscription' : undefined
}

async function coverItem(
  ctx: Ctx,
  order: Order,
  idx: number,
  wanted: Exclude<Wanted, undefined>,
): Promise<{ item: OrderItem; covered: boolean; denial: string | null } | Fail> {
  const target = order.items[idx]!
  const asSale = { ...target, coverage: 'sale' as const, subscriptionId: null }
  if (wanted === 'sale') return { item: asSale, covered: false, denial: null }
  const resolved = await resolveItemCoverageSubscription({ orgId: ctx.orgId, order, target, idx })
  if (resolved.covered) {
    const item = {
      ...target,
      coverage: 'subscription' as const,
      subscriptionId: resolved.subscriptionId,
    }
    return { item, covered: true, denial: null }
  }
  if (wanted === 'subscription') return { error: coverageDenialMessage(resolved.reason) }
  const denial = resolved.reason === 'no_customer' ? null : coverageDenialMessage(resolved.reason)
  return { item: asSale, covered: false, denial }
}

async function resolveCoverage(
  ctx: Ctx,
  order: Order,
  input: SaveOrderInput,
  added: Map<string, SaveOrderInput['addedItems'][number]['coverage']>,
): Promise<Coverage | Fail> {
  const items = [...order.items]
  const notices: string[] = []
  const autoset: OrderItem[] = []
  for (let idx = 0; idx < items.length; idx++) {
    const id = items[idx]!.id
    const wanted = wantedCoverage(items[idx]!, input, added)
    if (!wanted) continue
    const result = await coverItem(ctx, { ...order, items }, idx, wanted)
    if (isFail(result)) return result
    items[idx] = result.item
    if (!added.has(id)) continue
    if (result.covered && wanted === 'auto') autoset.push(result.item)
    if (result.denial) notices.push(result.denial)
  }
  return { items, notices, autoset }
}

/** @remarks One professional per sale (#487): a chosen seller goes to every line; new lines get the sale's current one. Lines of an older sale keep their own until the seller is changed. */
async function saleSeller(
  ctx: Ctx,
  order: Order,
  input: SaveOrderInput,
  kept: readonly OrderItem[],
): Promise<{ userId: string; rewrite: boolean } | Fail> {
  const chosen = input.sellerUserId ?? null
  const userId = chosen ?? orderSellerId(kept) ?? ctx.uid
  if (chosen === null && input.addedItems.length === 0) return { userId, rewrite: false }
  const hasService =
    kept.some((item) => item.kind === 'service') ||
    input.addedItems.some((item) => item.kind === 'service')
  const fail = await checkAttribution(ctx, order, userId, hasService ? 'service' : 'product')
  return fail ?? { userId, rewrite: chosen !== null }
}

type ResolvedDiscount = { cents: number; percent: number | null }

const DISCOUNT_ABOVE_SUBTOTAL = 'Desconto não pode ser maior que o subtotal da venda'

/** @remarks A percentage is kept as typed and re-applied to the current subtotal on every save, so "10%" stays 10% when lines change; an amount stays fixed. */
function discountOf(
  order: Order,
  discount: SaveOrderInput['discount'],
  items: OrderItem[],
): ResolvedDiscount | Fail {
  const subtotalCents = computeOrderTotals(items, 0).subtotalCents
  if (discount === null) {
    const percent = order.discountPercent ?? null
    if (percent !== null) return { cents: percentDiscountCents(subtotalCents, percent), percent }
    return order.discountCents > subtotalCents
      ? { error: DISCOUNT_ABOVE_SUBTOTAL }
      : { cents: order.discountCents, percent: null }
  }
  const value = discount.value.trim()
  if (value === '' || value === '0') return { cents: 0, percent: null }
  if (discount.mode === 'percent') {
    const percent = parsePercentInput(value)
    if (percent === null) return { error: 'Percentual de desconto inválido (até 100%)' }
    return { cents: percentDiscountCents(subtotalCents, percent), percent }
  }
  const cents = parseBRLInput(value)
  if (cents === null || cents < 0) return { error: 'Desconto inválido' }
  if (cents > subtotalCents) return { error: DISCOUNT_ABOVE_SUBTOTAL }
  return { cents, percent: null }
}

function trackCoverage(ctx: Ctx, before: Order, after: Coverage, input: SaveOrderInput): void {
  for (const item of after.autoset) {
    if (!item.subscriptionId) continue
    track('order_item_coverage_autoset', {
      org_id: ctx.orgId,
      user_id: ctx.uid,
      order_id: before.id,
      item_ref_id: item.refId,
      subscription_id: item.subscriptionId,
    })
  }
  for (const update of input.updatedItems) {
    const from = before.items.find((i) => i.id === update.id)
    const to = after.items.find((i) => i.id === update.id)
    if (!from || !to || !update.coverage || coverageOf(from) === coverageOf(to)) continue
    track('order_item_coverage_overridden', {
      org_id: ctx.orgId,
      user_id: ctx.uid,
      order_id: before.id,
      item_ref_id: from.refId,
      from: coverageOf(from),
      to: coverageOf(to),
    })
  }
}

async function buildOrder(
  ctx: Ctx,
  input: SaveOrderInput,
): Promise<{ order: Order; before: Order; coverage: Coverage; keptCount: number } | Fail> {
  const before = await baseOrder(ctx, input.orderId)
  if (isFail(before)) return before
  const customerId = await resolveCustomer(ctx, before, input.customer)
  if (isFail(customerId)) return customerId
  const kept = keptItems(before, input)
  if (isFail(kept)) return kept
  const seller = await saleSeller(ctx, before, input, kept)
  if (isFail(seller)) return seller
  const added = await newItems(ctx, before, input.addedItems, seller.userId)
  if (isFail(added)) return added
  if (kept.length + added.length === 0) {
    return {
      error: input.orderId
        ? 'Venda precisa de pelo menos um item — cancele a venda em vez disso'
        : 'Adicione pelo menos um item',
    }
  }
  const keptWithSeller = seller.rewrite
    ? kept.map((item) => ({ ...item, attributedUserId: seller.userId }))
    : kept
  const draft: Order = { ...before, customerId, items: [...keptWithSeller, ...added] }
  const addedCoverage = new Map(added.map((item, i) => [item.id, input.addedItems[i]?.coverage]))
  const coverage = await resolveCoverage(ctx, draft, input, addedCoverage)
  if (isFail(coverage)) return coverage
  const discount = discountOf(before, input.discount, coverage.items)
  if (isFail(discount)) return discount
  const totals = computeOrderTotals(coverage.items, discount.cents)
  const order: Order = {
    ...draft,
    items: coverage.items,
    discountCents: discount.cents,
    discountPercent: discount.percent,
    subtotalCents: totals.subtotalCents,
    totalCents: totals.totalCents,
    updatedAt: new Date().toISOString(),
  }
  return { order, before, coverage, keptCount: kept.length }
}

async function contextFor(
  input: SaveOrderInput,
): Promise<{ ctx: Ctx; data: SaveOrderInput } | Fail> {
  const parsed = SaveOrderInput.safeParse(input)
  if (!parsed.success) return { error: 'Dados da venda inválidos' }
  const r = await requireOrgCtx()
  if (!r.ok) return { error: r.error }
  return {
    ctx: { orgId: r.ctx.membership.orgId, uid: r.ctx.session.uid, membership: r.ctx.membership },
    data: parsed.data,
  }
}

export type PreviewOrderResult =
  | {
      ok: true
      kept: Record<string, OrderCoverage>
      added: OrderCoverage[]
      notices: string[]
      subscription: { remaining: number | null } | null
    }
  | { ok: false; error: string }

/** @remarks Read-only dry run of `saveOrder` so the dialog shows plan coverage as items and customer change. A customer registered inline has no plan yet, so it previews as no customer (and is not created). */
export async function previewOrder(input: SaveOrderInput): Promise<PreviewOrderResult> {
  const resolved = await contextFor(input)
  if (isFail(resolved)) return { ok: false, error: resolved.error }
  const { ctx, data } = resolved
  const built = await buildOrder(ctx, {
    ...data,
    customer: data.customer?.mode === 'new' ? { mode: 'none' } : data.customer,
  })
  if (isFail(built)) return { ok: false, error: built.error }
  const items = built.coverage.items
  return {
    ok: true,
    kept: Object.fromEntries(items.slice(0, built.keptCount).map((i) => [i.id, coverageOf(i)])),
    added: items.slice(built.keptCount).map(coverageOf),
    notices: built.coverage.notices,
    subscription: await loadSubscriptionCoverage(ctx.orgId, built.order.customerId),
  }
}

/** @remarks Applies the whole sale dialog in one write: a new sale is inserted only now, an open one is patched once. A customer registered inline is created first (it stands on its own if the sale write fails). */
export async function saveOrder(input: SaveOrderInput): Promise<SaveOrderResult> {
  const resolved = await contextFor(input)
  if (isFail(resolved)) return { ok: false, error: resolved.error }
  const { ctx, data } = resolved

  let attemptInput = data
  for (let attempt = 1; ; attempt++) {
    const result = await writeOrder(ctx, attemptInput)
    if (!('changed' in result)) return result
    attemptInput = keepResolvedCustomer(attemptInput, result.customerId)
    if (attempt >= MAX_WRITE_ATTEMPTS) {
      return { ok: false, error: 'Esta venda foi alterada em outro aparelho. Tente de novo.' }
    }
  }
}

const MAX_WRITE_ATTEMPTS = 3

type Changed = { readonly changed: true; readonly customerId: string | null }

function keepResolvedCustomer(input: SaveOrderInput, customerId: string | null): SaveOrderInput {
  if (input.customer?.mode !== 'new' || customerId === null) return input
  return { ...input, customer: { mode: 'existing', customerId } }
}

/** @remarks The dialog sends changes by item id, so a sale another device changed meanwhile is rebuilt from its current version and the change applied again; nothing is overwritten. */
async function writeOrder(ctx: Ctx, data: SaveOrderInput): Promise<SaveOrderResult | Changed> {
  const built = await buildOrder(ctx, data)
  if (isFail(built)) return { ok: false, error: built.error }
  const { order, before, coverage } = built

  const writeError = data.orderId
    ? await patchOpenOrder(ctx.orgId, order.id, {
        expectedUpdatedAt: before.updatedAt,
        items: order.items,
        discountCents: order.discountCents,
        discountPercent: order.discountPercent ?? null,
        subtotalCents: order.subtotalCents,
        totalCents: order.totalCents,
        customerId: order.customerId,
      })
    : await insertOrder(order)
  if (writeError === ORDER_CHANGED) return { changed: true, customerId: order.customerId }
  if (writeError) return { ok: false, error: writeError }

  trackCoverage(ctx, before, coverage, data)
  revalidatePath('/orders', 'layout')
  return { ok: true, orderId: order.id, notices: coverage.notices }
}
