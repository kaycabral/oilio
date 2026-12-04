import type { Appointment, BlockSegment, HoursRange } from '@/domain'
import { isBookableSlot } from './grid-slot'

/** @remarks Only a scheduled appointment that has not started yet can be moved by dragging. */
export function isDraggableAppointment(
  appointment: Pick<Appointment, 'status'>,
  startMin: number,
  nowMin: number | null,
): boolean {
  return appointment.status === 'scheduled' && (nowMin === null || startMin > nowMin)
}

/** @remarks The start (minutes from midnight) under a drag of `deltaPx` from `originMin`, snapped to the slot size. */
export function dragTargetMin(args: {
  originMin: number
  deltaPx: number
  slotMinutes: number
  minutePx: number
}): number {
  const { originMin, deltaPx, slotMinutes, minutePx } = args
  return originMin + Math.round(deltaPx / minutePx / slotMinutes) * slotMinutes
}

/** @remarks Whether the whole moved appointment fits at `startMin`: inside the grid and business hours, after now, off blocks and clear of the other scheduled appointments of the column. */
export function canDropAppointment(args: {
  startMin: number
  durationMinutes: number
  nowMin: number | null
  window: { startMin: number; endMin: number }
  dayHours: readonly HoursRange[]
  hasBusinessHours: boolean
  blockSegments: readonly BlockSegment[]
  others: readonly { startMin: number; endMin: number }[]
}): boolean {
  const { startMin, durationMinutes, nowMin, window, others } = args
  const endMin = startMin + durationMinutes
  if (startMin < window.startMin || endMin > window.endMin) return false
  if (nowMin !== null && startMin < nowMin) return false
  if (others.some((o) => o.startMin < endMin && startMin < o.endMin)) return false
  return isBookableSlot({ ...args, slotMinutes: durationMinutes })
}
