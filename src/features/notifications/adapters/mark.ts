import { computeSnoozeUntil, type SnoozeOption } from '@/features/notifications/core/snooze'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'

export type MarkResult = { ok: true } | { ok: false; error: string }

async function updateNotification(
  orgId: string,
  notificationId: string,
  changes: TablesUpdate<'notifications'>,
): Promise<MarkResult> {
  const db = await sessionDb()
  const { data, error } = await db
    .from('notifications')
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('id', notificationId)
    .select('id')
  if (error) return { ok: false, error: messageForCategory(classifyError(error)) }
  if (data.length === 0) return { ok: false, error: 'Notificação não encontrada' }
  return { ok: true }
}

export async function markNotificationRead(
  orgId: string,
  notificationId: string,
  _actorUid: string,
): Promise<MarkResult> {
  return updateNotification(orgId, notificationId, { read_at: new Date().toISOString() })
}

export async function snoozeNotification({
  orgId,
  notificationId,
  option,
  tz,
  now = new Date(),
}: {
  orgId: string
  notificationId: string
  option: SnoozeOption
  actorUid: string
  tz: string
  now?: Date
}): Promise<MarkResult> {
  const snoozedUntil = computeSnoozeUntil(option, now, tz)
  return updateNotification(orgId, notificationId, { snoozed_until: snoozedUntil })
}

export async function dispatchedNotification(
  orgId: string,
  notificationId: string,
  dispatch: { channel: string; templateBody: string },
): Promise<MarkResult> {
  return updateNotification(orgId, notificationId, {
    dispatched_at: new Date().toISOString(),
    dispatch: { dispatchedChannel: dispatch.channel, dispatchedBody: dispatch.templateBody },
  })
}
