import type { Appointment, OrderStatus } from '@/domain'

export type AppointmentOrderLink = { orderId: string; status: OrderStatus }

export type CheckoutState =
  'scheduled' | 'in_service' | 'to_charge' | 'paid' | 'cancelled' | 'no_show'

/** @remarks Where an appointment stands between the chair and the register: attended (`completed`) splits into `to_charge` until its sale closes, then `paid`. */
export function checkoutStateOf(
  status: Appointment['status'],
  order: AppointmentOrderLink | null | undefined,
): CheckoutState {
  if (status === 'completed') return order?.status === 'closed' ? 'paid' : 'to_charge'
  return status
}

export function countToCharge(
  appointments: readonly Pick<Appointment, 'id' | 'status'>[],
  orders: Readonly<Record<string, AppointmentOrderLink>>,
): number {
  return appointments.filter((a) => checkoutStateOf(a.status, orders[a.id] ?? null) === 'to_charge')
    .length
}
