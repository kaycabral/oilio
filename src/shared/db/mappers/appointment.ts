import { Appointment } from '@/domain/types/appointment'
import type { Json, Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, toJson, toJsonOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeAppointment = Schema.decodeUnknownSync(Appointment)

const TRACKING_KEYS = [
  'cancelledAt',
  'cancelledBy',
  'cancelledNoticeMinutes',
  'rescheduledAt',
  'rescheduledBy',
  'rescheduledNoticeMinutes',
  'noShowMarkedAt',
  'noShowMarkedBy',
] as const

function trackingFromJson(blob: Json | null): Record<string, Json> {
  const out: Record<string, Json> = {}
  if (blob === null || typeof blob !== 'object' || Array.isArray(blob)) return out
  for (const key of TRACKING_KEYS) {
    const value = blob[key]
    if (value !== undefined) out[key] = value
  }
  return out
}

function trackingOf(appointment: Appointment): Record<string, unknown> {
  const tracking: Record<string, unknown> = {}
  for (const key of TRACKING_KEYS) {
    const value = appointment[key]
    if (value !== undefined) tracking[key] = value
  }
  return tracking
}

export function appointmentFromRow(row: Tables<'appointments'>): Appointment {
  return decodeAppointment({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    memberOperationId: row.member_operation_id,
    customerId: row.customer_id,
    serviceId: row.service_id,
    customerUserId: row.customer_user_id,
    memberOperatorUserId: row.member_operator_user_id,
    startAt: iso(row.start_at),
    endAt: iso(row.end_at),
    status: row.status,
    servicePriceCentsSnapshot: row.service_price_cents_snapshot,
    serviceDurationMinutesSnapshot: row.service_duration_minutes_snapshot,
    commissionSnapshot: row.commission_snapshot,
    cancellationPolicySnapshot: row.cancellation_policy_snapshot,
    attribution: row.attribution,
    ...trackingFromJson(row.tracking),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

/**
 * @param memberId - the membership id behind `memberOperationId`
 * (`member_operations.member_id`); the caller resolves it, since the Data API
 * has no derived insert.
 */
export function appointmentToRow(
  appointment: Appointment,
  memberId: string,
): TablesInsert<'appointments'> {
  return {
    org_id: appointment.orgId,
    id: appointment.id,
    unit_id: appointment.unitId,
    member_id: memberId,
    member_operation_id: appointment.memberOperationId,
    customer_id: appointment.customerId,
    service_id: appointment.serviceId,
    customer_user_id: appointment.customerUserId,
    member_operator_user_id: appointment.memberOperatorUserId,
    start_at: appointment.startAt,
    end_at: appointment.endAt,
    status: appointment.status,
    service_price_cents_snapshot: appointment.servicePriceCentsSnapshot,
    service_duration_minutes_snapshot: appointment.serviceDurationMinutesSnapshot,
    commission_snapshot: toJsonOrNull(appointment.commissionSnapshot),
    cancellation_policy_snapshot: toJsonOrNull(appointment.cancellationPolicySnapshot),
    tracking: toJson(trackingOf(appointment)),
    attribution: toJsonOrNull(appointment.attribution),
    created_at: appointment.createdAt,
    updated_at: appointment.updatedAt,
  }
}
