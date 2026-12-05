import type { Appointment, OrderStatus } from '@/domain'

export type AppointmentOrderLink = { orderId: string; status: OrderStatus }

export type CheckoutState =
  'scheduled' | 'in_service' | 'to_charge' | 'paid' | 'cancelled' | 'no_show'

type CheckoutAppointment = Pick<Appointment, 'status' | 'endAt'>

function hasEnded(appointment: CheckoutAppointment, nowMs: number): boolean {
  return Date.parse(appointment.endAt) <= nowMs
}

/**
 * @remarks Where an appointment stands between the chair and the register. The agenda records what happened or will happen, so a scheduled appointment whose time is over counts as being attended even if nobody pressed start; attended (`completed`) splits into `to_charge` until its sale closes, then `paid`.
 */
export function checkoutStateOf(
  appointment: CheckoutAppointment,
  order: AppointmentOrderLink | null | undefined,
  nowMs: number,
): CheckoutState {
  if (order?.status === 'closed' && appointment.status !== 'cancelled') return 'paid'
  if (appointment.status === 'completed') return 'to_charge'
  if (appointment.status === 'scheduled' && hasEnded(appointment, nowMs)) return 'in_service'
  return appointment.status
}

/**
 * @remarks Pending charge, without forcing anyone to finish the attendance: attended and unpaid, or still open after its time is over.
 */
export function isPendingCharge(
  appointment: CheckoutAppointment,
  order: AppointmentOrderLink | null | undefined,
  nowMs: number,
): boolean {
  const state = checkoutStateOf(appointment, order, nowMs)
  if (state === 'to_charge') return true
  return state === 'in_service' && hasEnded(appointment, nowMs)
}
