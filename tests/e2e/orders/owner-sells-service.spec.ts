import { expect, test } from '../fixtures'
import { selectRows } from '../helpers/admin-db'
import { addCatalogItemToOrder } from '../helpers/orders'
import { choosePaymentMethod } from '../helpers/select'
import { seedService } from '../helpers/session'

test.describe('Dono vende serviço sem cadastro de profissional (#361)', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('o dono de uma organização nova fecha uma venda de serviço', async ({ org, authedPage }) => {
    await seedService(org.orgId, { name: 'Corte', priceCents: 5000, unitId: org.unitIds[0] })

    await authedPage.goto('/orders/new')
    await addCatalogItemToOrder(authedPage, 'Corte')
    const row = authedPage.getByRole('listitem').filter({ hasText: 'Corte' })
    await expect(row.getByRole('combobox', { name: 'Executor' })).toHaveText('E2E Owner')

    await choosePaymentMethod(authedPage, 'cash')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()
    const confirmDialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await expect(confirmDialog).toBeVisible()
    await confirmDialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()

    await expect
      .poll(async () => (await selectRows('orders', { org_id: org.orgId })).map((o) => o.status))
      .toEqual(['closed'])
  })
})
