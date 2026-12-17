import { expect, test } from '../fixtures'
import { seedAppointment, seedCustomer, seedService, uniqueWhatsapp } from '../helpers/session'

const STORAGE_KEY = 'oilio:agenda:offline'

function inMinutes(minutes: number): string {
  const at = new Date(Date.now() + minutes * 60_000)
  at.setUTCSeconds(0, 0)
  return at.toISOString()
}

test.describe('agenda without internet', () => {
  test('shows the saved agenda offline, read-only, and forgets it on sign out', async ({
    authedPage: page,
    org,
  }) => {
    const serviceId = await seedService(org.orgId, {
      name: 'Corte Degradê',
      durationMinutes: 30,
      priceCents: 5000,
    })
    const mobile = uniqueWhatsapp()
    const customerId = await seedCustomer(org.orgId, { name: 'Marisa Offline Souza', mobile })
    await seedAppointment({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      memberOperationId: org.memberOperationIds[0]!,
      customerId,
      serviceId,
      startAt: inMinutes(60),
      endAt: inMinutes(90),
    })

    await page.goto('/agenda')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()
    await expect
      .poll(() =>
        page.evaluate(
          async () =>
            (await caches.match('/agenda/offline', { cacheName: 'oilio-shells-v1' })) !== undefined,
        ),
      )
      .toBe(true)
    const saved = await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY)
    expect(saved).toContain('Marisa')
    expect(saved).not.toContain('Souza')
    expect(saved).not.toContain(mobile)

    await page.context().setOffline(true)
    await page.reload()
    await expect(
      page.getByText(/Sem internet: mostrando a agenda salva às \d{2}:\d{2}/),
    ).toBeVisible()
    await expect(page.getByText(/· Marisa$/)).toBeVisible()
    await expect(page.getByText(/Corte Degradê · /)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Novo agendamento' })).toHaveCount(0)

    await page.context().setOffline(false)
    await expect(page.getByRole('button', { name: 'Novo agendamento' }).first()).toBeVisible()
    await page.getByRole('button', { name: 'Conta' }).click()
    await page.getByRole('menuitem', { name: 'Sair' }).click()
    await page.waitForURL(/\/login/)
    expect(await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY)).toBeNull()

    await page.context().setOffline(true)
    await page.goto('/agenda').catch(() => undefined)
    await expect(page.getByText('Agenda indisponível sem internet')).toBeVisible()
    await expect(page.getByText(/Marisa/)).toHaveCount(0)
  })
})
