import type { Appointment } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { PG_EXCLUSION_VIOLATION, sqlStateOf } from '@/shared/db/errors'
import { appointmentToRow } from '@/shared/db/mappers/appointment'
import { logger } from '@cbrl/log'
import 'server-only'

export type BookingCommitResult = { ok: true } | { ok: false; error: 'slot_taken' }

export type BookingCommitInput = {
  appointment: Appointment
  memberId: string
  actorUid: string
  via: string
}

/** @remarks
 * Whether a write failed on `appointments_no_double_book`, the exclusion
 * constraint that keeps a professional from holding two scheduled
 * appointments at overlapping times (SQLSTATE 23P01).
 */
export function isSlotTaken(error: unknown): boolean {
  return sqlStateOf(error) === PG_EXCLUSION_VIOLATION
}

export function logDoubleBookBlocked(
  appointment: Pick<Appointment, 'orgId' | 'id' | 'memberOperationId' | 'unitId' | 'startAt'> & {
    endAt?: string
  },
  actorUid: string,
  via: string,
): void {
  logger.warn('appointment.double_book_blocked', {
    orgId: appointment.orgId,
    actorUid,
    via,
    appointmentId: appointment.id,
    memberOperationId: appointment.memberOperationId,
    unitId: appointment.unitId,
    startAt: appointment.startAt,
    endAt: appointment.endAt,
  })
}

export async function commitAppointmentBooking({
  appointment,
  memberId,
  actorUid,
  via,
}: BookingCommitInput): Promise<BookingCommitResult> {
  const db = await sessionDb()
  const { error } = await db.from('appointments').insert(appointmentToRow(appointment, memberId))
  if (!error) return { ok: true }
  if (!isSlotTaken(error)) throw error
  logDoubleBookBlocked(appointment, actorUid, via)
  return { ok: false, error: 'slot_taken' }
}
