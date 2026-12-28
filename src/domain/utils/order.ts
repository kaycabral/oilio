import type { CommissionRule, MemberServiceCommission } from '../types/member-operation'
import { coverageOf, type Order, type OrderItem } from '../types/order'

export type OrderTotals = {
  subtotalCents: number
  totalCents: number
}

/** @remarks Prices a line being written: the printed price of a scale label as it is, otherwise quantity times price, rounded to the cent. A stored line is never priced again: read its `totalCents`. Mirrors `private.order_item_total_cents`, and the database refuses any other value. */
export function computeItemLineTotal(
  item: Pick<OrderItem, 'quantity' | 'unitPriceCents'> & {
    labelTotalCents?: number | null | undefined
  },
): number {
  if (typeof item.labelTotalCents === 'number') return item.labelTotalCents
  const thousandths = Math.round(item.quantity * 1000)
  return Math.round((thousandths * item.unitPriceCents) / 1000)
}

export function withLineTotal<T extends Parameters<typeof computeItemLineTotal>[0]>(
  item: T,
): T & { totalCents: number } {
  return { ...item, totalCents: computeItemLineTotal(item) }
}

export function computeOrderTotals(
  items: readonly Pick<OrderItem, 'totalCents' | 'coverage'>[],
  discountCents: number,
): OrderTotals {
  const subtotalCents = items
    .filter((it) => coverageOf(it) === 'sale')
    .reduce((acc, it) => acc + it.totalCents, 0)
  const totalCents = Math.max(0, subtotalCents - discountCents)
  return { subtotalCents, totalCents }
}

export function coveredServiceQuantity(
  items: readonly Pick<OrderItem, 'quantity' | 'kind' | 'coverage'>[],
): number {
  return items
    .filter((it) => it.kind === 'service' && coverageOf(it) === 'subscription')
    .reduce((acc, it) => acc + it.quantity, 0)
}

export function coveredItemQuantity(
  items: readonly Pick<OrderItem, 'quantity' | 'coverage'>[],
): number {
  return items
    .filter((it) => coverageOf(it) === 'subscription')
    .reduce((acc, it) => acc + it.quantity, 0)
}

export function stockDecrementTargets(
  items: readonly OrderItem[],
): { refId: string; quantity: number }[] {
  return items
    .filter((it) => it.kind === 'product')
    .map((it) => ({ refId: it.refId, quantity: it.quantity }))
}

export function hasSaleItem(items: readonly Pick<OrderItem, 'coverage'>[]): boolean {
  return items.some((it) => coverageOf(it) === 'sale')
}

export function computeCommissionAmountCents(itemTotalCents: number, rule: CommissionRule): number {
  if (rule.kind === 'percentage') {
    return Math.round((itemTotalCents * rule.value) / 100)
  }
  return rule.value
}

export function isOrderEditable(order: Pick<Order, 'status'>): boolean {
  return order.status === 'open'
}

export type CommissionAccrual = {
  orderItemId: string
  attributedUserId: string
  attributedMemberName: string
  itemKind: OrderItem['kind']
  itemName: string
  itemTotalCents: number
  commissionKind: CommissionRule['kind']
  commissionValue: number
  amountCents: number
}

export type ItemCommission = { rule: CommissionRule; source: 'member' | 'item' }

/** @remarks The rule a close applies to a line: the professional's own rule for that service, else the line's. Mirrors `private.member_service_commission`. */
export function resolveItemCommission(
  item: Pick<OrderItem, 'kind' | 'refId' | 'attributedUserId' | 'commission'>,
  memberCommissions: readonly MemberServiceCommission[] = [],
): ItemCommission | null {
  if (item.kind === 'service') {
    const own = memberCommissions.find(
      (c) => c.userId === item.attributedUserId && c.serviceId === item.refId,
    )
    if (own) return { rule: own.commission, source: 'member' }
  }
  return item.commission ? { rule: item.commission, source: 'item' } : null
}

/** @remarks A product may pay commission only from a line total up (#174), captured on the line at sale. Mirrors `private.order_item_reaches_commission_min`. */
export function reachesCommissionMin(
  item: Pick<OrderItem, 'commissionMinTotalCents'>,
  itemTotalCents: number,
): boolean {
  return (
    item.commissionMinTotalCents === undefined || itemTotalCents >= item.commissionMinTotalCents
  )
}

export function accrueCommissionForItem(
  item: OrderItem,
  resolveMemberName: (userId: string) => string = () => '',
  memberCommissions: readonly MemberServiceCommission[] = [],
): CommissionAccrual | null {
  if (coverageOf(item) === 'subscription') return null
  const resolved = resolveItemCommission(item, memberCommissions)
  if (!resolved) return null
  const itemTotalCents = item.totalCents
  if (!reachesCommissionMin(item, itemTotalCents)) return null
  const amountCents = computeCommissionAmountCents(itemTotalCents, resolved.rule)
  if (amountCents <= 0) return null
  return {
    orderItemId: item.id,
    attributedUserId: item.attributedUserId,
    attributedMemberName: item.attributedUserId ? resolveMemberName(item.attributedUserId) : '',
    itemKind: item.kind,
    itemName: item.name,
    itemTotalCents,
    commissionKind: resolved.rule.kind,
    commissionValue: resolved.rule.value,
    amountCents,
  }
}
