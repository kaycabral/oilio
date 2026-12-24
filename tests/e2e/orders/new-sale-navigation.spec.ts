import { expect, test } from '../fixtures'
import { addCatalogItemToOrder } from '../helpers/orders'
import { choosePaymentMethod } from '../helpers/select'
import { seedProduct } from '../helpers/session'

test.describe('Navegação de vendas pelo cliente (#363, #400)', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('abrir a nova venda e fechá-la mostram o diálogo, nunca a página 404', async ({
    org,
    authedPage,
  }) => {
    await seedProduct(org.orgId, { name: 'Pomada', priceCents: 3000, unitId: org.unitIds[0] })

    await authedPage.goto('/orders')
    await authedPage.getByRole('link', { name: 'Nova venda' }).click()
    await expect(authedPage).toHaveURL(/\/orders\/new$/)
    await expect(authedPage.getByRole('dialog', { name: 'Venda avulsa' })).toBeVisible()
    await expect(authedPage.getByText('Página não encontrada')).toBeHidden()

    await addCatalogItemToOrder(authedPage, 'Pomada')
    await choosePaymentMethod(authedPage, 'pix')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()

    await expect(authedPage).toHaveURL(/\/orders\/(?!new\b)[^/?]+\?confirm=1&pay=pix$/)
    const confirmDialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await expect(confirmDialog).toBeVisible()
    await expect(authedPage.getByText('Página não encontrada')).toBeHidden()

    await confirmDialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()
    await expect(authedPage.getByText('Página não encontrada')).toBeHidden()
    const orderUrl = new URL(authedPage.url()).pathname

    await authedPage.goto('/orders')
    await authedPage.locator(`a[href="${orderUrl}"]`).first().click()
    await expect(authedPage).toHaveURL(new RegExp(`${orderUrl}$`))
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()
    await expect(authedPage.getByText('Página não encontrada')).toBeHidden()
  })

  test('o atalho Nova venda da navegação fecha a venda com um diálogo só (#444)', async ({
    org,
    authedPage,
  }) => {
    await seedProduct(org.orgId, { name: 'Pomada', priceCents: 3000, unitId: org.unitIds[0] })

    await authedPage.goto('/orders')
    const navRow = authedPage.getByRole('link', { name: 'Vendas' }).first()
    await navRow.hover()
    await authedPage.getByRole('button', { name: 'Novo em Vendas' }).click()
    await expect(authedPage.getByRole('dialog', { name: 'Venda avulsa' })).toBeVisible()

    await addCatalogItemToOrder(authedPage, 'Pomada')
    await choosePaymentMethod(authedPage, 'pix')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()

    await expect(authedPage).toHaveURL(/\/orders\/(?!new\b)[^/?]+\?confirm=1&pay=pix$/)
    const confirmDialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await expect(confirmDialog).toBeVisible()
    const dialogs = authedPage.getByRole('dialog', { includeHidden: true })
    await expect(dialogs).toHaveCount(1)

    await confirmDialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()
    await expect(dialogs).toHaveCount(1)
  })
})
