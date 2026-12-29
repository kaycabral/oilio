import { canAccessUnit, coverageOf, measureUnitOf, type Membership, type Order } from '@/domain'
import { loadOrderById } from '@/features/orders/adapters/order-financial-read'
import { canOperateOpenOrder } from '@/features/orders/adapters/order-write-helpers'
import type { PrintedSale } from '@/features/orders/core/printed-sale'
import { SalePayment } from '@/features/orders/core/sale-payment'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { getCustomerById } from '@/shared/org/customer-read'
import { getOrg } from '@/shared/org/org'
import { getUnitById, getUnitTaxIdentity, listUnitIds } from '@/shared/org/unit-read'
import 'server-only'
import { z } from 'zod'

async function loadPayments(order: Order): Promise<PrintedSale['payments']> {
  if (order.status !== 'closed') return null
  const db = await sessionDb()
  const row = must(
    await db
      .from('orders')
      .select('payments')
      .eq('org_id', order.orgId)
      .eq('id', order.id)
      .maybeSingle(),
  )
  const split = z.array(SalePayment).safeParse(row?.payments)
  if (split.success) return split.data
  return order.paymentMethod ? [{ method: order.paymentMethod, amountCents: order.totalCents }] : []
}

/** @remarks What the sale prints: a quote while open, a receipt once closed; null for a cancelled one or for whoever may not see it. Reads only: printing never creates the public link. */
export async function loadPrintedSale(
  membership: Membership,
  orderId: string,
): Promise<PrintedSale | null> {
  const { orgId } = membership
  const order = await loadOrderById(orgId, orderId)
  if (!order || order.status === 'cancelled') return null
  if (!canAccessUnit(membership, order.unitId) || !canOperateOpenOrder(membership, order.items)) {
    return null
  }
  const lines = order.items
    .filter((item) => coverageOf(item) === 'sale')
    .map((item) => ({
      name: item.name,
      quantity: item.quantity,
      measureUnit: measureUnitOf(item),
      unitPriceCents: item.unitPriceCents,
      totalCents: item.totalCents,
    }))
  if (lines.length === 0) return null

  const [org, unit, unitIds, taxIdentity, customer, payments] = await Promise.all([
    getOrg(orgId),
    getUnitById(orgId, order.unitId),
    listUnitIds(orgId),
    getUnitTaxIdentity(orgId, order.unitId),
    order.customerId ? getCustomerById(orgId, order.customerId) : null,
    loadPayments(order),
  ])
  if (!org || !unit) return null
  return {
    payments,
    closedAt: order.closedAt ? new Date(order.closedAt) : null,
    cnpj: taxIdentity?.kind === 'company' ? taxIdentity.taxId : null,
    storeName: org.name,
    unitName: unitIds.length > 1 ? unit.name : '',
    address: unit.address,
    phone: unit.mobile,
    logoUrl: org.branding.logoUrl,
    receiptLogoUrl: org.branding.receiptLogoUrl,
    number: order.number,
    customerName: customer?.name ?? null,
    printedAt: new Date(),
    timeZone: unit.timezone,
    lines,
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    discountPercent: order.discountPercent ?? null,
    totalCents: order.totalCents,
  }
}
