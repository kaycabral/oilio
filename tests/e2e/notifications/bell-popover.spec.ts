import type { Notification, NotificationType } from '@/domain'
import { notificationToRow } from '@/shared/db/mappers/notification'
import { must } from '@/shared/db/query'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'

async function seedNotification(
  orgId: string,
  unitId: string,
  type: NotificationType,
  eventKey: string,
): Promise<string> {
  const notifId = `e2e-notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const now = new Date().toISOString()

  const doc: Notification = {
    id: notifId,
    orgId,
    unitId,
    type,
    source: 'cron',
    eventKey,
    customerId: null,
    appointmentId: null,
    subscriptionId: null,
    payload: {},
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

test.describe.serial('Notification bell + popover', () => {
  test('AC-01/AC-03: bell shows badge + popover renders items', async ({ org, authedPage }) => {
    const unitId = org.unitIds[0]!
    await seedNotification(org.orgId, unitId, 'birthday', `e2e-birthday-${Date.now()}`)
    await seedNotification(org.orgId, unitId, 'new_customer', `e2e-newcust-${Date.now()}`)

    await authedPage.goto('/agenda')

    const bellButton = authedPage.getByRole('button', { name: 'Notificações' })
    await expect(bellButton).toBeVisible()

    const loaded = authedPage.waitForResponse(
      (r) => /\/api\/notifications\?/.test(r.url()) && r.ok(),
    )
    await bellButton.click()
    await loaded

    const popover = authedPage.locator('[data-slot="popover-content"]')
    await expect(popover).toBeVisible()

    await expect(popover.getByText('Aniversário')).toBeVisible()
    await expect(popover.getByText('Novo cliente')).toBeVisible()
    await expect(popover.getByText('Ver todas')).toBeVisible()
  })

  test('AC-04: 0 unread → no badge + empty state', async ({ authedPage }) => {
    await authedPage.goto('/agenda')

    const bellButton = authedPage.getByRole('button', { name: 'Notificações' })
    await expect(bellButton).toBeVisible()

    const badge = bellButton.locator('.rounded-full')
    await expect(badge).toBeHidden()

    await bellButton.click()

    const popover = authedPage.locator('[data-slot="popover-content"]')
    await expect(popover).toBeVisible()
    await expect(popover.getByText('Nenhuma notificação pendente')).toBeVisible()
  })
})
