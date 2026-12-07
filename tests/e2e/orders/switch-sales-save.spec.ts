import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { readRow, seedCustomer, seedOpenOrder, uniqueWhatsapp } from '../helpers/session'

test.describe('Venda: salvar depois de abrir outra venda pela lista', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('troca o cliente da segunda venda aberta sem salvar a primeira (kept-mounted dialog)', async ({
    org,
    authedPage,
  }) => {
    const ana = await seedCustomer(org.orgId, { name: 'Ana Primeira', mobile: uniqueWhatsapp() })
    const bruno = await seedCustomer(org.orgId, { name: 'Bruno Segundo', mobile: uniqueWhatsapp() })
    await seedCustomer(org.orgId, { name: 'Carla Nova', mobile: uniqueWhatsapp() })
    const base = {
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      attributedUserId: org.uid,
    }
    await seedOpenOrder({ ...base, customerId: ana })
    const secondId = await seedOpenOrder({ ...base, customerId: bruno })

    await authedPage.goto('/orders')
    await authedPage.getByText(/· Ana Primeira/).click()
    await expect(authedPage.getByRole('dialog').getByText('Ana Primeira').first()).toBeVisible()
    await authedPage.keyboard.press('Escape')
    await expect(authedPage.getByRole('dialog')).toBeHidden()

    await authedPage.getByText(/· Bruno Segundo/).click()
    const dialog = authedPage.getByRole('dialog')
    await expect(dialog.getByText('Bruno Segundo').first()).toBeVisible()
    await dialog.locator('#order-customer').click()
    await authedPage.keyboard.type('Carla')
    await authedPage.getByRole('option', { name: /Carla Nova/ }).click()
    await dialog.getByRole('button', { name: 'Salvar' }).click()

    await expect(authedPage.getByText('Venda atualizada')).toBeVisible()
    await expect
      .poll(async () => (await readRow('orders', rowRef(org.orgId, secondId)))?.customer_id)
      .not.toBe(bruno)
    await expect(authedPage.getByText(/· Carla Nova/)).toBeVisible()
  })
})
