import { Notification } from '@/domain/types/notification'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { isoOrNull, toJsonValue } from '@/shared/db/mappers/json'
import { jsonObject } from '@/shared/db/mappers/json-object'
import { Schema } from 'effect'

const decodeNotification = Schema.decodeUnknownSync(Notification)

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

export function notificationFromRow(row: Tables<'notifications'>): Notification {
  const dispatch = jsonObject(row.dispatch)
  return decodeNotification({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    type: row.type,
    source: row.source,
    eventKey: row.event_key,
    customerId: row.customer_id,
    appointmentId: row.appointment_id,
    subscriptionId: row.subscription_id,
    payload: row.payload,
    readAt: isoOrNull(row.read_at),
    dispatchedAt: isoOrNull(row.dispatched_at),
    dispatchedChannel: stringOrNull(dispatch['dispatchedChannel']),
    dispatchedBody: stringOrNull(dispatch['dispatchedBody']),
    validUntil: isoOrNull(row.valid_until),
    snoozedUntil: isoOrNull(row.snoozed_until),
    createdAt: isoOrNull(row.created_at),
  })
}

export function notificationToRow(n: Notification): TablesInsert<'notifications'> {
  const dispatch =
    n.dispatchedChannel === null && n.dispatchedBody === null
      ? null
      : { dispatchedChannel: n.dispatchedChannel, dispatchedBody: n.dispatchedBody }
  return {
    org_id: n.orgId,
    id: n.id,
    unit_id: n.unitId,
    type: n.type,
    source: n.source,
    event_key: n.eventKey,
    customer_id: n.customerId,
    appointment_id: n.appointmentId,
    subscription_id: n.subscriptionId,
    read_at: n.readAt,
    dispatched_at: n.dispatchedAt,
    valid_until: n.validUntil,
    snoozed_until: n.snoozedUntil,
    payload: toJsonValue(n.payload),
    dispatch,
    created_at: n.createdAt,
    updated_at: n.createdAt,
  }
}
