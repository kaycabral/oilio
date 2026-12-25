import { OrderStatus } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { chunkIds, must, readAllPages, uniqueIds } from '@/shared/db/query'
import 'server-only'

export type AppointmentOrderLinkRow = { orderId: string; status: OrderStatus }

/** @remarks The live sale (open or closed, never cancelled) behind each appointment, keyed by appointment id; a closed one wins over a reopened duplicate. */
export async function listOrderLinksForAppointments(
  orgId: string,
  appointmentIds: readonly string[],
): Promise<Record<string, AppointmentOrderLinkRow>> {
  if (appointmentIds.length === 0) return {}
  const db = await sessionDb()
  const chunks = await Promise.all(
    chunkIds(uniqueIds(appointmentIds)).map((ids) =>
      readAllPages((from, to) =>
        db
          .from('orders')
          .select('id, appointment_id, status')
          .eq('org_id', orgId)
          .in('appointment_id', ids)
          .in('status', ['open', 'closed'])
          .order('id')
          .range(from, to),
      ),
    ),
  )
  const rows = chunks.flat()
  const links: Record<string, AppointmentOrderLinkRow> = {}
  for (const row of rows) {
    if (!row.appointment_id) continue
    const status = OrderStatus.parse(row.status)
    const current = links[row.appointment_id]
    if (current?.status === 'closed') continue
    links[row.appointment_id] = { orderId: row.id, status }
  }
  return links
}

export async function hasClosedOrderForAppointment(
  orgId: string,
  appointmentId: string,
): Promise<boolean> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('orders')
      .select('id')
      .eq('org_id', orgId)
      .eq('appointment_id', appointmentId)
      .eq('status', 'closed')
      .limit(1),
  )
  return rows.length > 0
}
