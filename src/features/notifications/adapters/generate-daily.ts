import {
  UnitAgendaConfig,
  getBusinessHoursForDay,
  getOrgDayBoundsUtc,
  hhmmToMinutes,
  shiftDateInOrgTz,
  toOrgTime,
  unitBusinessHours,
  type BusinessHours,
} from '@/domain'
import { createNotification } from '@/features/notifications/adapters/create-notification'
import type { OilioClient } from '@/shared/db/client'
import { chunkIds, must, readAllPages, uniqueIds } from '@/shared/db/query'
import { z } from 'zod'

const decodeAgenda = (value: unknown) => UnitAgendaConfig.parse(value)

const CurrentPeriod = z.object({ endAt: z.string() })
const decodeCurrentPeriod = (value: unknown) => CurrentPeriod.safeParse(value)

type DailyUnit = { id: string; timezone: string; agenda: UnitAgendaConfig }

/** @remarks
 * Daily cron, per unit shortly before it opens: birthdays of the org's
 * customers and the subscription touches (expiring tomorrow, expired
 * yesterday, overdue for a week). `db` is the cron route's service client.
 */
export async function generateDailyNotifications(
  db: OilioClient,
  now: Date = new Date(),
): Promise<number> {
  const orgs = await readAllPages((from, to) =>
    db.from('orgs').select('org_id').order('org_id').range(from, to),
  )
  let created = 0

  for (const { org_id: orgId } of orgs) {
    const rows = must(await db.from('units').select('id, timezone, agenda').eq('org_id', orgId))
    const units: DailyUnit[] = rows.map((r) => ({
      id: r.id,
      timezone: r.timezone,
      agenda: decodeAgenda(r.agenda),
    }))

    for (const unit of units) {
      const unitTime = toOrgTime(now.toISOString(), unit.timezone)
      const today = unitTime.dateISO
      const currentMinutes = unitTime.hour * 60 + unitTime.minute
      if (
        !shouldProcessUnit(unitBusinessHours(unit.agenda), today, unit.timezone, currentMinutes)
      ) {
        continue
      }
      created += await generateBirthdayNotifications(db, orgId, unit, today)
      created += await generateSubscriptionTouchNotifications(db, orgId, unit, today)
    }
  }

  return created
}

function shouldProcessUnit(
  businessHours: BusinessHours | null,
  today: string,
  tz: string,
  currentMinutes: number,
): boolean {
  const ranges = getBusinessHoursForDay(businessHours, today, tz)
  if (ranges.length === 0) return currentMinutes >= 300 && currentMinutes <= 360

  const openMinutes = Math.min(...ranges.map((r) => hhmmToMinutes(r.open)))
  const windowStart = openMinutes - 45
  const windowEnd = openMinutes - 15
  return currentMinutes >= windowStart && currentMinutes <= windowEnd
}

async function generateBirthdayNotifications(
  db: OilioClient,
  orgId: string,
  unit: DailyUnit,
  today: string,
): Promise<number> {
  const monthDay = today.slice(5)
  const customers = await readAllPages((from, to) =>
    db.from('customers').select('id, user_id').eq('org_id', orgId).order('id').range(from, to),
  )
  const userIds = uniqueIds(customers.map((c) => c.user_id))
  if (userIds.length === 0) return 0
  const pages = await Promise.all(
    chunkIds(userIds).map(async (ids) =>
      must(await db.from('users').select('uid, birth_date').in('uid', ids)),
    ),
  )
  const users = pages.flat()
  const birthDateByUid = new Map(users.map((u) => [u.uid, u.birth_date] as const))
  let created = 0

  for (const customer of customers) {
    const birthDate = birthDateByUid.get(customer.user_id)
    if (!birthDate || birthDate.slice(5) !== monthDay) continue

    const { endUtc } = getOrgDayBoundsUtc(today, unit.timezone)
    const made = await createNotification(db, {
      orgId,
      unitId: unit.id,
      type: 'birthday',
      source: 'cron',
      customerId: customer.id,
      appointmentId: null,
      subscriptionId: null,
      payload: { date: today },
      eventKey: `birthday-${today}-customer-${customer.id}-unit-${unit.id}`,
      validUntil: endUtc,
    })
    if (made) created++
  }

  return created
}

async function generateSubscriptionTouchNotifications(
  db: OilioClient,
  orgId: string,
  unit: DailyUnit,
  today: string,
): Promise<number> {
  const subscriptions = await readAllPages((from, to) =>
    db
      .from('subscriptions')
      .select('id, customer_id, current_period')
      .eq('org_id', orgId)
      .in('status', ['active', 'past_due'])
      .order('id')
      .range(from, to),
  )
  const tomorrow = shiftDateInOrgTz(today, 1, unit.timezone)
  const yesterday = shiftDateInOrgTz(today, -1, unit.timezone)
  const sevenDaysAgo = shiftDateInOrgTz(today, -7, unit.timezone)
  let created = 0

  for (const sub of subscriptions) {
    const period = decodeCurrentPeriod(sub.current_period)
    if (!period.success || !period.data.endAt) continue

    const endDate = toOrgTime(period.data.endAt, unit.timezone).dateISO
    for (const touch of matchSubscriptionTouches(endDate, tomorrow, yesterday, sevenDaysAgo)) {
      const made = await createNotification(db, {
        orgId,
        unitId: unit.id,
        type: touch.type,
        source: 'cron',
        customerId: sub.customer_id,
        appointmentId: null,
        subscriptionId: sub.id,
        payload: { periodEndDate: endDate },
        eventKey: `${touch.type}-sub-${sub.id}-unit-${unit.id}`,
        validUntil: touch.validUntil,
      })
      if (made) created++
    }
  }

  return created
}

type SubscriptionTouch = {
  type: 'subscription_expiring_tomorrow' | 'subscription_expired' | 'subscription_overdue_followup'
  validUntil: string | null
}

function matchSubscriptionTouches(
  endDate: string,
  tomorrow: string,
  yesterday: string,
  sevenDaysAgo: string,
): SubscriptionTouch[] {
  const touches: SubscriptionTouch[] = []

  if (endDate === tomorrow) {
    touches.push({ type: 'subscription_expiring_tomorrow', validUntil: null })
  }
  if (endDate === yesterday) {
    touches.push({ type: 'subscription_expired', validUntil: null })
  }
  if (endDate === sevenDaysAgo) {
    touches.push({ type: 'subscription_overdue_followup', validUntil: null })
  }

  return touches
}
