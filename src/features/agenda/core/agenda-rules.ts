import type { Appointment, BlockSegment, HoursRange } from '@/domain'
import { canDropAppointment } from './appointment-drag'
import { isBookableSlot } from './grid-slot'

export type PlacedAppointment = {
  id: string
  memberOperationId: string
  status: Appointment['status']
  startMin: number
  endMin: number
}

export type AgendaRules = {
  serves: (memberOperationId: string, serviceId: string) => boolean
  bookableAt: (memberOperationId: string, startMin: number) => boolean
  canDropAt: (
    appointment: { id: string; durationMinutes: number },
    memberOperationId: string,
    startMin: number,
  ) => boolean
}

/** @remarks Where a new booking may start and where a dragged appointment may land, for any professional column of the day. */
export function agendaRules(args: {
  appointments: readonly PlacedAppointment[]
  memberOperations: readonly { id: string; catalogServiceIds: readonly string[] }[]
  blockSegments: readonly BlockSegment[]
  nowMin: number | null
  allowPast?: boolean
  slotMinutes: number
  dayHours: readonly HoursRange[]
  hasBusinessHours: boolean
  window: { startMin: number; endMin: number }
}): AgendaRules {
  const { appointments, nowMin, slotMinutes, dayHours, hasBusinessHours, window } = args
  const blocksOf = (memberOperationId: string) =>
    args.blockSegments.filter(
      (b) => b.memberOperationId === null || b.memberOperationId === memberOperationId,
    )
  return {
    serves: (memberOperationId, serviceId) =>
      args.memberOperations.some(
        (m) => m.id === memberOperationId && m.catalogServiceIds.includes(serviceId),
      ),
    bookableAt: (memberOperationId, startMin) =>
      (args.allowPast === true || nowMin === null || startMin >= nowMin) &&
      isBookableSlot({
        startMin,
        slotMinutes,
        dayHours,
        hasBusinessHours,
        blockSegments: blocksOf(memberOperationId),
      }),
    canDropAt: (appointment, memberOperationId, startMin) =>
      canDropAppointment({
        startMin,
        durationMinutes: appointment.durationMinutes,
        nowMin: args.allowPast === true ? null : nowMin,
        window,
        dayHours,
        hasBusinessHours,
        blockSegments: blocksOf(memberOperationId),
        others: appointments.filter(
          (o) =>
            o.id !== appointment.id &&
            (o.status === 'scheduled' || o.status === 'in_service') &&
            o.memberOperationId === memberOperationId,
        ),
      }),
  }
}
