import type { Appointment } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { must, readAllPages } from '@/shared/db/query'
import 'server-only'

export async function getAppointmentById(
  orgId: string,
  appointmentId: string,
): Promise<Appointment | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', appointmentId)
      .maybeSingle(),
  )
  return row ? appointmentFromRow(row) : null
}

/** @remarks
 * Appointments of a unit starting in `[startUtc, endUtc]`. `memberOperationId`
 * narrows to that professional's agenda.
 */
export async function listUnitAppointmentsInRange(
  orgId: string,
  unitId: string,
  range: { startUtc: string; endUtc: string },
  options: {
    memberOperationId?: string
    includeCancelled?: boolean
  } = {},
): Promise<Appointment[]> {
  const { memberOperationId = '', includeCancelled = false } = options
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .gte('start_at', range.startUtc)
      .lte('start_at', range.endUtc)
    if (!includeCancelled) query = query.neq('status', 'cancelled')
    if (memberOperationId !== '') query = query.eq('member_operation_id', memberOperationId)
    return query.order('id').range(from, to)
  })
  return rows.map(appointmentFromRow)
}

export async function listMemberOperationAppointmentsInRange(
  orgId: string,
  memberOperationId: string,
  range: { startUtc: string; endUtc: string },
): Promise<Appointment[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq('member_operation_id', memberOperationId)
      .gte('start_at', range.startUtc)
      .lte('start_at', range.endUtc)
      .neq('status', 'cancelled')
      .order('id')
      .range(from, to),
  )
  return rows.map(appointmentFromRow)
}

export async function listAppointmentsByMemberOperationId(
  orgId: string,
  memberOperationId: string,
): Promise<Appointment[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq('member_operation_id', memberOperationId)
      .order('id')
      .range(from, to),
  )
  return rows.map(appointmentFromRow)
}
