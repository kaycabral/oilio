import { type Appointment, intervalsOverlap } from '@/domain'

type OverrunAppointment = Pick<
  Appointment,
  'id' | 'memberOperationId' | 'startAt' | 'endAt' | 'endedAt' | 'status'
>

const HOLDS_SLOT: ReadonlySet<Appointment['status']> = new Set(['scheduled', 'in_service'])

/** @remarks Ids of running-late appointments whose extension reaches into another active appointment of the same professional. */
export function overrunConflictIds(appointments: readonly OverrunAppointment[]): Set<string> {
  const ids = new Set<string>()
  for (const late of appointments) {
    if (!late.endedAt || late.endedAt <= late.endAt || late.status !== 'in_service') continue
    const extension = { startAt: late.endAt, endAt: late.endedAt }
    const clashes = appointments.some(
      (other) =>
        other.id !== late.id &&
        other.memberOperationId === late.memberOperationId &&
        HOLDS_SLOT.has(other.status) &&
        intervalsOverlap(extension, other),
    )
    if (clashes) ids.add(late.id)
  }
  return ids
}
