import type { Appointment, BookingLimits } from '@/domain'
import {
  evaluateBookingLimits,
  type BookingLimitsCheck,
} from '@/features/booking/core/booking-limits'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { must } from '@/shared/db/query'
import 'server-only'

export type { BookingLimitsCheck }

async function loadCustomerAppointments(orgId: string, customerId: string): Promise<Appointment[]> {
  const db = await sessionDb()
  const rows = must(
    await db.from('appointments').select('*').eq('org_id', orgId).eq('customer_id', customerId),
  )
  return rows.map(appointmentFromRow)
}

export async function checkBookingLimits(args: {
  orgId: string
  orgTimezone: string
  customerId: string
  limits: BookingLimits
  proposedStartAt: string
  now?: Date
  excludeAppointmentId?: string
}): Promise<BookingLimitsCheck> {
  const customerAppointments = await loadCustomerAppointments(args.orgId, args.customerId)
  const appointments = customerAppointments.filter((a) => a.id !== args.excludeAppointmentId)

  return evaluateBookingLimits({
    appointments,
    limits: args.limits,
    proposedStartAt: args.proposedStartAt,
    orgTimezone: args.orgTimezone,
    now: args.now ?? new Date(),
  })
}
