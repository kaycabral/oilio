import type { Notification } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { notificationFromRow } from '@/shared/db/mappers/notification'
import { must, readAllPages } from '@/shared/db/query'

function isSnoozedAt(snoozedUntil: string | null, now: Date): boolean {
  if (!snoozedUntil) return false
  return new Date(snoozedUntil).getTime() > now.getTime()
}

export type NotificationDoc = Notification

export async function listNotificationsForUnit(
  orgId: string,
  unitId: string,
  opts: { type?: string; limit?: number } = {},
): Promise<NotificationDoc[]> {
  const db = await sessionDb()
  let query = db.from('notifications').select('*').eq('org_id', orgId).eq('unit_id', unitId)
  if (opts.type) query = query.eq('type', opts.type)
  const rows = must(
    await query
      .order('created_at', { ascending: false, nullsFirst: false })
      .limit(opts.limit ?? 50),
  )
  return rows.map(notificationFromRow)
}

export type UnitNotification = {
  id: string
  type: string
  customerId: string | null
  payload: Record<string, unknown>
  createdAt: string | null
  unitId: string
}

export type UnitNotificationsResult = {
  items: UnitNotification[]
  unreadCount: number
}

export async function fetchUnreadNotificationsForUnit({
  orgId,
  unitId,
  limit,
  now = new Date(),
  allowedTypes,
}: {
  orgId: string
  unitId: string
  limit: number
  now?: Date
  allowedTypes?: readonly string[]
}): Promise<UnitNotificationsResult> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('notifications')
      .select('*')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .is('read_at', null)
      .is('dispatched_at', null)
      .order('id')
      .range(from, to),
  )

  const allowed = allowedTypes ? new Set(allowedTypes) : null
  const visible = rows
    .map(notificationFromRow)
    .filter((n) => !isSnoozedAt(n.snoozedUntil, now))
    .filter((n) => !allowed || allowed.has(n.type))

  const instant = (v: string | null): number => (v === null ? 0 : new Date(v).getTime())
  const items: UnitNotification[] = visible
    .slice()
    .sort((a, b) => instant(b.createdAt) - instant(a.createdAt))
    .slice(0, limit)
    .map((n) => ({
      id: n.id,
      type: n.type,
      customerId: n.customerId,
      payload: n.payload,
      createdAt: n.createdAt,
      unitId: n.unitId,
    }))

  return { items, unreadCount: visible.length }
}

export async function getNotificationById(
  orgId: string,
  notificationId: string,
): Promise<NotificationDoc | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('notifications')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', notificationId)
      .maybeSingle(),
  )
  return row ? notificationFromRow(row) : null
}
