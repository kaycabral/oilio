import { z } from 'zod'

import { NonEmptyString, NonNegativeInt } from '@/domain/value-objects'
import { Attribution } from './attribution'
import { CommissionRule } from './member-operation'
import { CancellationPolicy } from './unit'

export const APPOINTMENT_STATUSES = [
  'scheduled',
  'in_service',
  'completed',
  'cancelled',
  'no_show',
] as const
export const AppointmentStatus = z.literal(APPOINTMENT_STATUSES)
export type AppointmentStatus = z.infer<typeof AppointmentStatus>

export const AppointmentActorRole = z.literal(['customer', 'staff', 'system'])
export type AppointmentActorRole = z.infer<typeof AppointmentActorRole>

export const Appointment = z.object({
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  memberOperationId: z.string(),
  customerId: z.string(),
  serviceId: z.string(),
  startAt: z.string(),
  endAt: z.string(),
  endedAt: z.string().optional(),
  status: AppointmentStatus,
  servicePriceCentsSnapshot: NonNegativeInt,
  serviceDurationMinutesSnapshot: NonNegativeInt,
  commissionSnapshot: CommissionRule.nullable(),
  cancellationPolicySnapshot: CancellationPolicy.nullable(),
  customerUserId: NonEmptyString,
  memberOperatorUserId: z.string().nullable(),
  cancelledAt: z.string().optional(),
  cancelledBy: AppointmentActorRole.optional(),
  cancelledNoticeMinutes: z.number().optional(),
  rescheduledAt: z.string().optional(),
  rescheduledBy: AppointmentActorRole.optional(),
  rescheduledNoticeMinutes: z.number().optional(),
  noShowMarkedAt: z.string().optional(),
  noShowMarkedBy: z.string().optional(),
  attribution: Attribution.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Appointment = z.infer<typeof Appointment>

export function computeNoticeMinutes(scheduledStartAt: string, actionAt: string): number {
  const start = new Date(scheduledStartAt).getTime()
  const at = new Date(actionAt).getTime()
  return Math.floor((start - at) / 60_000)
}
