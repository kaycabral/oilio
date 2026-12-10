import type { NotificationType } from '@/domain'
import type { OilioClient } from '@/shared/db/client'
import { toJsonValue } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { randomUUID } from 'node:crypto'

export type CreateNotificationInput = {
  orgId: string
  unitId: string
  type: NotificationType
  source: 'cron' | 'event'
  customerId: string | null
  appointmentId: string | null
  subscriptionId: string | null
  payload: Record<string, unknown>
  eventKey: string
  validUntil: string | null
}

/** @remarks
 * Creates a notification unless one with the same type, event key and unit
 * already exists (the event key makes every generator idempotent). Returns
 * whether a row was created.
 */
export async function createNotification(
  db: OilioClient,
  input: CreateNotificationInput,
): Promise<boolean> {
  const now = new Date().toISOString()
  const inserted = must(
    await db
      .from('notifications')
      .upsert(
        {
          org_id: input.orgId,
          id: randomUUID(),
          unit_id: input.unitId,
          type: input.type,
          source: input.source,
          event_key: input.eventKey,
          customer_id: input.customerId,
          appointment_id: input.appointmentId,
          subscription_id: input.subscriptionId,
          payload: toJsonValue(input.payload),
          valid_until: input.validUntil,
          created_at: now,
          updated_at: now,
        },
        { onConflict: 'org_id,event_key,type,unit_id', ignoreDuplicates: true },
      )
      .select('id'),
  )
  return inserted.length > 0
}
