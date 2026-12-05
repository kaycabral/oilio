import { expect, test } from '../fixtures'
import { expectFilterValue } from '../helpers/select'
import { seedCatalogItem, seedOpenOrder } from '../helpers/session'

test.describe('Migrated surfaces — filtered-empty keeps the filters (#1073)', () => {
  test('catalog: a service exists but the product filter is empty', async ({ org, authedPage }) => {
    await seedCatalogItem(org.orgId, { kind: 'service', name: `Serviço ${Date.now()}` })

    await authedPage.goto('/catalog?kind=product')

    await expect(authedPage.getByRole('heading', { name: 'Catálogo' })).toBeVisible()
    await expect(authedPage.getByText(/nenhum item corresponde a esses filtros/i)).toBeVisible()
    await expect(authedPage.getByText(/nenhum item no catálogo/i)).toBeHidden()
  })

  test('orders: an open sale exists but the "Fechadas" tab is empty', async ({
    org,
    authedPage,
  }) => {
    await seedOpenOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId: null,
      attributedUserId: org.uid,
    })

    await authedPage.goto('/orders?status=closed')
    await expect(authedPage.getByRole('heading', { name: 'Vendas' })).toBeVisible()
    await expectFilterValue(authedPage, 'Status', 'Fechadas')
    await expect(authedPage.getByText(/nenhuma venda corresponde a esses filtros/i)).toBeVisible()
    await expect(authedPage.getByText('Nenhuma venda registrada')).toBeHidden()
  })
})
