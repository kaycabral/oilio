import type { NotificationType } from '@/domain'
import { createNotification } from '@/features/notifications/adapters/create-notification'
import { sessionDb, type OilioClient } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { logger } from '@cbrl/log'
import 'server-only'

const SUBSCRIPTION_EXPIRY_TYPES: NotificationType[] = [
  'subscription_expiring_tomorrow',
  'subscription_expired',
  'subscription_overdue_followup',
]

function text(payload: Record<string, unknown>, key: string): string {
  const value = payload[key]
  return typeof value === 'string' ? value : ''
}

async function notifyEveryUnit(
  db: OilioClient,
  orgId: string,
  opts: {
    type: NotificationType
    customerId: string | null
    subscriptionId: string | null
    eventKeyPrefix: string
    payload: Record<string, unknown>
  },
): Promise<void> {
  const units = must(await db.from('units').select('id').eq('org_id', orgId))
  for (const unit of units) {
    await createNotification(db, {
      orgId,
      unitId: unit.id,
      type: opts.type,
      source: 'event',
      customerId: opts.customerId,
      appointmentId: null,
      subscriptionId: opts.subscriptionId,
      payload: opts.payload,
      eventKey: `${opts.eventKeyPrefix}-unit-${unit.id}`,
      validUntil: null,
    })
  }
}

async function react(
  db: OilioClient,
  tag: string,
  actorId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const orgId = text(payload, 'orgId')
  if (!orgId) return
  if (tag === 'customer.created') {
    await notifyEveryUnit(db, orgId, {
      type: 'new_customer',
      customerId: actorId,
      subscriptionId: null,
      eventKeyPrefix: `new_customer-${actorId}`,
      payload: { customerName: text(payload, 'name'), customerMobile: text(payload, 'mobile') },
    })
    return
  }
  const subscriptionId = text(payload, 'subscriptionId')
  if (!subscriptionId) return
  if (tag === 'subscription.charge_failed') {
    await notifyEveryUnit(db, orgId, {
      type: 'payment_failure',
      customerId: null,
      subscriptionId,
      eventKeyPrefix: `payment_failure-sub-${subscriptionId}-v0`,
      payload: { reason: text(payload, 'reason'), subscriptionId },
    })
    return
  }
  if (tag === 'subscription.activated') {
    must(
      await db
        .from('notifications')
        .update({ valid_until: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('org_id', orgId)
        .eq('subscription_id', subscriptionId)
        .is('dispatched_at', null)
        .in('type', SUBSCRIPTION_EXPIRY_TYPES),
    )
  }
}

/** @remarks
 * The notifications a domain fact raises: a new customer and a failed charge
 * notify every unit of the org; an activated subscription expires its pending
 * expiry reminders. Best effort, like the reactor it replaces: a failure is
 * logged and never fails the caller's write.
 */
export async function dispatchNotificationReactions(
  tag: string,
  actorId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    await react(await sessionDb(), tag, actorId, payload)
  } catch (error) {
    logger.warn('notification.reaction_failed', { tag, error: String(error) })
  }
}
