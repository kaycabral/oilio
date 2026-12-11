import { z } from 'zod'
import { expect, test } from '../fixtures'
import { rowRef, updateRows } from '../helpers/admin-db'
import { addDays } from '../helpers/date'
import { readJson } from '../helpers/rest-json'
import { CRON_SECRET } from '../helpers/secrets'
import { readRow, rowsWhere, seedCustomer, seedSubscription } from '../helpers/session'

async function patchSubscriptionPeriod(orgId: string, subId: string, endAt: string): Promise<void> {
  const row = await readRow('subscriptions', rowRef(orgId, subId))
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
  const rows = await rowsWhere('notifications', 'subscription_id', subId)
  return rows.filter((r) => r.org_id === orgId && r.type === 'subscription_expiring_tomorrow')
}

const TODAY = '2030-01-07'
const TOMORROW = addDays(TODAY, 1)
const CRON_NOW = `${TODAY}T11:30:00.000Z`

async function runDailyCron(baseURL: string | undefined): Promise<void> {
  const res = await fetch(
    `${baseURL}/api/cron/daily-notifications?now=${encodeURIComponent(CRON_NOW)}`,
    { method: 'POST', headers: { authorization: `Bearer ${CRON_SECRET}` } },
  )
  expect(res.ok).toBe(true)
  await readJson(res, (value: unknown) => z.object({ created: z.number() }).parse(value))
}

test.describe.serial('Notification cron — subscription touches', () => {
  test('AC-07: D-1 creates subscription_expiring_tomorrow', async ({ org, baseURL }) => {
    const customerId = await seedCustomer(org.orgId)
    const subId = await seedSubscription(org.orgId, customerId, { status: 'active' })
    await patchSubscriptionPeriod(org.orgId, subId, `${TOMORROW}T12:00:00.000Z`)

    await runDailyCron(baseURL)

    const docs = await readExpiringTomorrowNotifications(org.orgId, subId)
    expect(docs).toHaveLength(org.unitIds.length)
  })

  test('AC-10: idempotent — second cron call does not duplicate', async ({ org, baseURL }) => {
    const customerId = await seedCustomer(org.orgId)
    const subId = await seedSubscription(org.orgId, customerId, { status: 'active' })
    await patchSubscriptionPeriod(org.orgId, subId, `${TOMORROW}T12:00:00.000Z`)

    await runDailyCron(baseURL)
    await runDailyCron(baseURL)

    const docs = await readExpiringTomorrowNotifications(org.orgId, subId)
    expect(docs).toHaveLength(org.unitIds.length)
  })
})
