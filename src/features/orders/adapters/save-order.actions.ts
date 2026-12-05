'use server'

import {
  computeOrderTotals,
  coverageOf,
  ORDER_COVERAGES,
  type Membership,
  type Order,
  type OrderItem,
} from '@/domain'
import { coverageDenialMessage } from '@/features/orders/core/coverage-result'
import { snapshotCatalogItem } from '@/features/orders/core/order-helpers'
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
  patchOpenOrder,
  reevaluateCoverageForItems,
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
      attributedUserId: z.string().min(1).optional(),
      coverage: z.enum(ORDER_COVERAGES).optional(),
    }),
  ),
  addedItems: z.array(
    z.object({
      kind: z.enum(['service', 'product']),
      refId: z.string().min(1),
      quantity: z.number().int().min(1).max(999),
      attributedUserId: z.string().min(1),
      displayedPriceCents: z.number().int().min(0),
    }),
  ),
  discount: z.string().nullable(),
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

async function keptItems(
  ctx: Ctx,
  order: Order,
  input: SaveOrderInput,
): Promise<OrderItem[] | Fail> {
  const removed = new Set(input.removedItemIds)
  const updates = new Map(input.updatedItems.map((u) => [u.id, u]))
  const items: OrderItem[] = []
  for (const item of order.items) {
    if (removed.has(item.id)) continue
    const update = updates.get(item.id)
    if (update?.attributedUserId && update.attributedUserId !== item.attributedUserId) {
      const fail = await checkAttribution(ctx, order, update.attributedUserId, item.kind)
      if (fail) return fail
      items.push({ ...item, attributedUserId: update.attributedUserId })
    } else {
      items.push(item)
    }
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
): Promise<OrderItem[] | Fail> {
  const items: OrderItem[] = []
  for (const parsed of added) {
    const fail = await checkAttribution(ctx, order, parsed.attributedUserId, parsed.kind)
    if (fail) return fail
    const catalogItem = await getCatalogItemById(ctx.orgId, parsed.refId)
    const base = snapshotCatalogItem(catalogItem, parsed, order.unitId)
    if (typeof base === 'string') return { error: base }
    items.push({ id: genItemId(), ...base })
  }
  return items
}

type Coverage = { items: OrderItem[]; notices: string[]; autoset: OrderItem[] }

async function resolveCoverage(
  ctx: Ctx,
  order: Order,
  input: SaveOrderInput,
  addedIds: Set<string>,
): Promise<Coverage | Fail> {
  if (input.customer) {
    const items = await reevaluateCoverageForItems(ctx.orgId, order)
    return { items, notices: [], autoset: [] }
  }
  const forced = new Map(input.updatedItems.map((u) => [u.id, u.coverage]))
  const items = [...order.items]
  const notices: string[] = []
  const autoset: OrderItem[] = []
  for (let idx = 0; idx < items.length; idx++) {
    const target = items[idx]!
    const wanted = addedIds.has(target.id) ? 'auto' : forced.get(target.id)
    if (!wanted) continue
    if (wanted === 'sale') {
      items[idx] = { ...target, coverage: 'sale', subscriptionId: null }
      continue
    }
    const resolved = await resolveItemCoverageSubscription({
      orgId: ctx.orgId,
      order: { ...order, items },
      target,
      idx,
    })
    if (resolved.covered) {
      items[idx] = { ...target, coverage: 'subscription', subscriptionId: resolved.subscriptionId }
      if (wanted === 'auto') autoset.push(items[idx]!)
    } else if (wanted === 'subscription') {
      return { error: coverageDenialMessage(resolved.reason) }
    } else if (resolved.reason !== 'no_customer') {
      notices.push(coverageDenialMessage(resolved.reason))
    }
  }
  return { items, notices, autoset }
}

function discountOf(order: Order, discount: string | null, items: OrderItem[]): number | Fail {
  if (discount === null) return order.discountCents
  const cents = discount.trim() === '' ? 0 : parseBRLInput(discount)
  if (cents === null || cents < 0) return { error: 'Desconto inválido' }
  if (cents > computeOrderTotals(items, 0).subtotalCents) {
    return { error: 'Desconto não pode ser maior que o subtotal da venda' }
  }
  return cents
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
): Promise<{ order: Order; before: Order; coverage: Coverage } | Fail> {
  const before = await baseOrder(ctx, input.orderId)
  if (isFail(before)) return before
  const customerId = await resolveCustomer(ctx, before, input.customer)
  if (isFail(customerId)) return customerId
  const kept = await keptItems(ctx, before, input)
  if (isFail(kept)) return kept
  const added = await newItems(ctx, before, input.addedItems)
  if (isFail(added)) return added
  if (kept.length + added.length === 0) {
    return {
      error: input.orderId
        ? 'Venda precisa de pelo menos um item — cancele a venda em vez disso'
        : 'Adicione pelo menos um item',
    }
  }
  const draft: Order = { ...before, customerId, items: [...kept, ...added] }
  const coverage = await resolveCoverage(ctx, draft, input, new Set(added.map((i) => i.id)))
  if (isFail(coverage)) return coverage
  const discountCents = discountOf(before, input.discount, coverage.items)
  if (isFail(discountCents)) return discountCents
  const totals = computeOrderTotals(coverage.items, discountCents)
  const order: Order = {
    ...draft,
    items: coverage.items,
    discountCents,
    subtotalCents: totals.subtotalCents,
    totalCents: totals.totalCents,
    updatedAt: new Date().toISOString(),
  }
  return { order, before, coverage }
}

/** @remarks Applies the whole sale dialog in one write: a new sale is inserted only now, an open one is patched once. A customer registered inline is created first (it stands on its own if the sale write fails). */
export async function saveOrder(input: SaveOrderInput): Promise<SaveOrderResult> {
  const parsed = SaveOrderInput.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Dados da venda inválidos' }
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }
  const ctx: Ctx = {
    orgId: r.ctx.membership.orgId,
    uid: r.ctx.session.uid,
    membership: r.ctx.membership,
  }

  const built = await buildOrder(ctx, parsed.data)
  if (isFail(built)) return { ok: false, error: built.error }
  const { order, before, coverage } = built

  const writeError = parsed.data.orderId
    ? await patchOpenOrder(ctx.orgId, order.id, {
        items: order.items,
        discountCents: order.discountCents,
        subtotalCents: order.subtotalCents,
        totalCents: order.totalCents,
        customerId: order.customerId,
        updatedAt: order.updatedAt,
      })
    : await insertOrder(order)
  if (writeError) return { ok: false, error: writeError }

  trackCoverage(ctx, before, coverage, parsed.data)
  revalidatePath('/orders', 'layout')
  return { ok: true, orderId: order.id, notices: coverage.notices }
}
