import { Order } from '@/domain/types/order'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull, toJsonValue } from '@/shared/db/mappers/json'

const decodeOrder = (value: unknown) => Order.parse(value)

export function orderFromRow(row: Tables<'orders'>): Order {
  return decodeOrder({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    customerId: row.customer_id,
    appointmentId: row.appointment_id,
    status: row.status,
    closedAt: isoOrNull(row.closed_at),
    paymentMethod: row.payment_method,
    discountCents: row.discount_cents,
    discountPercent: row.discount_percent,
    number: row.number,
    sentAt: isoOrNull(row.sent_at),
    subtotalCents: row.subtotal_cents,
    totalCents: row.total_cents,
    items: row.items,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function orderToRow(order: Order): TablesInsert<'orders'> {
  return {
    org_id: order.orgId,
    id: order.id,
    unit_id: order.unitId,
    customer_id: order.customerId,
    appointment_id: order.appointmentId,
    status: order.status,
    closed_at: order.closedAt,
    payment_method: order.status === 'closed' ? order.paymentMethod : null,
    discount_cents: order.discountCents,
    discount_percent: order.discountPercent ?? null,
    subtotal_cents: order.subtotalCents,
    total_cents: order.totalCents,
    items: toJsonValue(order.items),
    created_at: order.createdAt,
    updated_at: order.updatedAt,
  }
}
