import { Schema } from 'effect'
import { expect, test } from '../fixtures'
import { rowRef, updateRows } from '../helpers/admin-db'
import { readJson } from '../helpers/rest-json'
import { CRON_SECRET } from '../helpers/secrets'
import {
  pgQueryProjection,
  pgReadProjection,
  seedCustomer,
  seedSubscription,
} from '../helpers/session'

async function patchSubscriptionPeriod(orgId: string, subId: string, endAt: string): Promise<void> {
  const row = await pgReadProjection('subscriptions', rowRef(orgId, subId))
  const current = row?.current_period
  if (current === null || typeof current !== 'object' || Array.isArray(current)) {
    throw new Error(`patchSubscriptionPeriod: subscription ${subId} not found`)
  }
  await updateRows(
    'subscriptions',
    { org_id: orgId, id: subId },
    { current_period: { ...current, endAt } },
  )
}

async function readExpiringTomorrowNotifications(
  orgId: string,
  subId: string,
): Promise<Record<string, unknown>[]> {
  const rows = await pgQueryProjection('notifications', 'subscription_id', subId)
  return rows.filter((r) => r.org_id === orgId && r.type === 'subscription_expiring_tomorrow')
}

function cronNowForDate(localDate: string): string {
  return `${localDate}T11:30:00.000Z`
}

function nextWeekday(): string {
  const d = new Date()
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1)
  return d.toISOString().slice(0, 10)
}

function shiftDate(dateISO: string, days: number): string {
  const d = new Date(dateISO + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

test.describe.serial('Notification cron — subscription touches', () => {
  test('AC-07: D-1 creates subscription_expiring_tomorrow', async ({ org, baseURL }) => {
    const customerId = await seedCustomer(org.orgId)
    const subId = await seedSubscription(org.orgId, customerId, { status: 'active' })

    const today = nextWeekday()
    const tomorrow = shiftDate(today, 1)
    const endAtUTC = `${tomorrow}T12:00:00.000Z`
    await patchSubscriptionPeriod(org.orgId, subId, endAtUTC)

    const now = cronNowForDate(today)
    const res = await fetch(
      `${baseURL}/api/cron/daily-notifications?now=${encodeURIComponent(now)}`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      },
    )
    expect(res.ok).toBe(true)
    const body = await readJson(
      res,
      Schema.decodeUnknownSync(Schema.Struct({ created: Schema.Number })),
    )
    expect(body.created).toBeGreaterThanOrEqual(1)

    const docs = await readExpiringTomorrowNotifications(org.orgId, subId)

    expect(docs.length).toBeGreaterThanOrEqual(1)
  })

  test('AC-10: idempotent — second cron call does not duplicate', async ({ org, baseURL }) => {
    const customerId = await seedCustomer(org.orgId)
    const subId = await seedSubscription(org.orgId, customerId, { status: 'active' })

    const today = nextWeekday()
    const tomorrow = shiftDate(today, 1)
    const endAtUTC = `${tomorrow}T12:00:00.000Z`
    await patchSubscriptionPeriod(org.orgId, subId, endAtUTC)

    const now = cronNowForDate(today)
    const first = await fetch(
      `${baseURL}/api/cron/daily-notifications?now=${encodeURIComponent(now)}`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      },
    )
    expect(
      (await readJson(first, Schema.decodeUnknownSync(Schema.Struct({ created: Schema.Number }))))
        .created,
    ).toBeGreaterThanOrEqual(1)

    const second = await fetch(
      `${baseURL}/api/cron/daily-notifications?now=${encodeURIComponent(now)}`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      },
    )
    expect(
      (await readJson(second, Schema.decodeUnknownSync(Schema.Struct({ created: Schema.Number }))))
        .created,
    ).toBe(0)

    const docs = await readExpiringTomorrowNotifications(org.orgId, subId)

    const unitCount = org.unitIds.length
    expect(docs).toHaveLength(unitCount)
  })
})
