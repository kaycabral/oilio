import type { Notification, NotificationType } from '@/domain'
import { notificationToRow } from '@/shared/db/mappers/notification'
import { must } from '@/shared/db/query'
import type { Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'

async function seedNotification(
  orgId: string,
  unitId: string,
  type: NotificationType,
): Promise<string> {
  const notifId = `e2e-notif-${Date.now()}-${randomBytes(4).toString('hex')}`
  const now = new Date().toISOString()
  const doc: Notification = {
    id: notifId,
    orgId,
    unitId,
    type,
    customerId: null,
    appointmentId: null,
    subscriptionId: null,
    payload: {},
    source: 'cron',
    eventKey: `${type}-${notifId}`,
    createdAt: now,
    readAt: null,
    dispatchedAt: null,
    dispatchedChannel: null,
    dispatchedBody: null,
    validUntil: null,
    snoozedUntil: null,
  }
  must(await adminDb().from('notifications').insert(notificationToRow(doc)))
  return notifId
}

async function openBellWithItem(authedPage: Page) {
  await authedPage.goto('/agenda')
  const loaded = authedPage.waitForResponse((r) => /\/api\/notifications\?/.test(r.url()) && r.ok())
  await authedPage.getByRole('button', { name: 'Notificações' }).click()
  await loaded
  const popover = authedPage.locator('[data-slot="popover-content"]')
  await expect(popover).toBeVisible()
  return popover
}

test.describe.serial('Notification read + snooze', () => {
  test('AC-16: marcar como lida remove do popover', async ({ org, authedPage }) => {
    await seedNotification(org.orgId, org.unitIds[0]!, 'order_stale')

    const popover = await openBellWithItem(authedPage)
    await expect(popover.getByText('Venda pendente')).toBeVisible()

    const readResponse = authedPage.waitForResponse(
      (r) => /\/api\/notifications\/.+\/read$/.test(r.url()) && r.request().method() === 'POST',
    )
    await popover.getByRole('button', { name: 'Marcar como lida' }).first().click()
    expect((await readResponse).ok()).toBe(true)

    await expect(popover.getByText('Venda pendente')).toBeHidden()
  })

  test('AC-17: adiar oculta do popover', async ({ org, authedPage }) => {
    await seedNotification(org.orgId, org.unitIds[0]!, 'order_stale')

    const popover = await openBellWithItem(authedPage)
    await expect(popover.getByText('Venda pendente')).toBeVisible()

    await popover.getByRole('button', { name: 'Adiar' }).first().click()
    const snoozeResponse = authedPage.waitForResponse(
      (r) => /\/api\/notifications\/.+\/snooze$/.test(r.url()) && r.request().method() === 'POST',
    )
    await authedPage.getByRole('menuitem', { name: 'Adiar 4h' }).click()
    expect((await snoozeResponse).ok()).toBe(true)

    await expect(popover.getByText('Venda pendente')).toBeHidden()
  })
})
