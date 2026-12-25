import { createNotification } from '@/features/notifications/adapters/create-notification'
import type { OilioClient } from '@/shared/db/client'
import { chunkIds, must, readAllPages, uniqueIds } from '@/shared/db/query'

const DEFAULT_ORDER_STALE_THRESHOLD_MS = 2 * 60 * 60 * 1000

async function generateOrderStaleNotifications(
  db: OilioClient,
  orgId: string,
  unitIds: ReadonlySet<string>,
  now: Date,
): Promise<number> {
  const orders = await readAllPages((from, to) =>
    db
      .from('orders')
      .select('id, appointment_id')
      .eq('org_id', orgId)
      .eq('status', 'open')
      .not('appointment_id', 'is', null)
      .order('id')
      .range(from, to),
  )
  const appointmentIds = uniqueIds(orders.map((o) => o.appointment_id))
  if (appointmentIds.length === 0) return 0
  const pages = await Promise.all(
    chunkIds(appointmentIds).map(async (ids) =>
      must(
        await db
          .from('appointments')
          .select('id, unit_id, start_at, service_duration_minutes_snapshot')
          .eq('org_id', orgId)
          .in('id', ids),
      ),
    ),
  )
  const appointments = pages.flat()
  const byId = new Map(appointments.map((a) => [a.id, a] as const))

  let created = 0
  for (const order of orders) {
    const appointment = order.appointment_id ? byId.get(order.appointment_id) : undefined
    if (!appointment || !order.appointment_id) continue

    const serviceEndMs =
      new Date(appointment.start_at).getTime() +
      appointment.service_duration_minutes_snapshot * 60 * 1000
    if (now.getTime() < serviceEndMs + DEFAULT_ORDER_STALE_THRESHOLD_MS) continue

    const unitId = appointment.unit_id
    if (!unitIds.has(unitId)) continue

    const made = await createNotification(db, {
      orgId,
      unitId,
      type: 'order_stale',
      source: 'cron',
      customerId: null,
      appointmentId: order.appointment_id,
      subscriptionId: null,
      payload: { orderId: order.id, serviceEndedAt: new Date(serviceEndMs).toISOString() },
      eventKey: `order_stale-order-${order.id}-unit-${unitId}`,
      validUntil: null,
    })
    if (made) created++
  }
  return created
}

/** @remarks Hourly cron: open orders whose appointment ended more than two hours ago. `db` is the cron route's service client. */
export async function generateHourlyNotifications(
  db: OilioClient,
  now: Date = new Date(),
): Promise<number> {
  const orgs = await readAllPages((from, to) =>
    db.from('orgs').select('org_id').order('org_id').range(from, to),
  )
  let created = 0
  for (const { org_id: orgId } of orgs) {
    const units = must(await db.from('units').select('id').eq('org_id', orgId))
    created += await generateOrderStaleNotifications(
      db,
      orgId,
      new Set(units.map((u) => u.id)),
      now,
    )
  }
  return created
}
