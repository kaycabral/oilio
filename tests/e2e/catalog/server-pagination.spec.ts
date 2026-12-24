import { expect, test } from '../fixtures'
import { seedCatalogItem } from '../helpers/session'

test.describe('Catálogo — paginação e busca no servidor (#538)', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('envia só a página pedida, navega pela URL e a busca volta pra página 1', async ({
    org,
    authedPage,
  }) => {
    const names = Array.from({ length: 12 }, (_, i) => `Pag Item ${String(i + 1).padStart(2, '0')}`)
    for (const name of names) {
      await seedCatalogItem(org.orgId, { kind: 'product', name })
    }

    await authedPage.goto('/catalog')
    await expect(authedPage.getByText('Pag Item 01')).toBeVisible()
    await expect(authedPage.getByText('Pag Item 10')).toBeVisible()
    await expect(authedPage.getByText('Pag Item 11')).toHaveCount(0)

    await authedPage.getByRole('button', { name: 'Próxima página' }).click()
    await expect(authedPage).toHaveURL(/page=2/)
    await expect(authedPage.getByText('Pag Item 11')).toBeVisible()
    await expect(authedPage.getByText('Pag Item 01')).toHaveCount(0)

    await authedPage
      .getByRole('button', { name: 'Buscar por nome, código ou código de barras…' })
      .click()
    await authedPage.getByRole('searchbox').fill('Item 05')
    await expect(authedPage).not.toHaveURL(/page=/)
    await expect(authedPage.getByText('Pag Item 05')).toBeVisible()
    await expect(authedPage.getByText('Pag Item 11')).toHaveCount(0)
  })
})
