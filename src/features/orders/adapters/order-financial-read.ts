import type { Commission, Order, Subscription } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { commissionFromRow } from '@/shared/db/mappers/commission'
import { orderFromRow } from '@/shared/db/mappers/order'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { must } from '@/shared/db/query'
import 'server-only'

export async function loadOpenOrdersForOrg(orgId: string): Promise<Order[]> {
  const db = await sessionDb()
  const rows = must(await db.from('orders').select('*').eq('org_id', orgId).eq('status', 'open'))
  return rows.map(orderFromRow)
}

export async function loadOrderById(orgId: string, orderId: string): Promise<Order | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('orders').select('*').eq('org_id', orgId).eq('id', orderId).maybeSingle(),
  )
  return row ? orderFromRow(row) : null
}

export async function findOpenOrderIdForAppointment(
  orgId: string,
  appointmentId: string,
): Promise<string | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('orders')
      .select('id')
      .eq('org_id', orgId)
      .eq('appointment_id', appointmentId)
      .eq('status', 'open')
      .limit(1)
      .maybeSingle(),
  )
  return row?.id ?? null
}

export async function loadClosedOrdersByAppointmentForOrg(
  orgId: string,
): Promise<Map<string, Order>> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('orders')
      .select('*')
      .eq('org_id', orgId)
      .eq('status', 'closed')
      .not('appointment_id', 'is', null),
  )
  const byAppointment = new Map<string, Order>()
  for (const row of rows) {
    const order = orderFromRow(row)
    if (order.appointmentId) byAppointment.set(order.appointmentId, order)
  }
  return byAppointment
}

export async function loadCommissionsForOrder(
  orgId: string,
  orderId: string,
): Promise<Commission[]> {
  const db = await sessionDb()
  const rows = must(
    await db.from('commissions').select('*').eq('org_id', orgId).eq('order_id', orderId),
  )
  return rows.map(commissionFromRow)
}

export async function loadActiveSubscriptionForCustomer(
  orgId: string,
  customerId: string,
): Promise<Subscription | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('subscriptions')
      .select('*')
      .eq('org_id', orgId)
      .eq('customer_id', customerId)
      .eq('status', 'active')
      .order('created_at')
      .order('id')
      .limit(1)
      .maybeSingle(),
  )
  return row ? subscriptionFromRow(row) : null
}
