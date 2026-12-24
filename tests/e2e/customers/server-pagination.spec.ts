import { expect, test } from '../fixtures'
import { seedCustomer, uniqueWhatsapp } from '../helpers/session'

test.describe('Clientes — paginação e busca no servidor (#538)', () => {
  test('envia só a página pedida, navega pela URL e a busca volta pra página 1', async ({
    org,
    authedPage,
  }) => {
    for (let i = 1; i <= 12; i++) {
      await seedCustomer(org.orgId, {
        name: `Pag Cliente ${String(i).padStart(2, '0')}`,
        mobile: uniqueWhatsapp(),
      })
    }

    await authedPage.goto('/customers')
    await expect(authedPage.getByText('Pag Cliente 01')).toBeVisible()
    await expect(authedPage.getByText('Pag Cliente 11')).toHaveCount(0)

    await authedPage.getByRole('button', { name: 'Próxima página' }).click()
    await expect(authedPage).toHaveURL(/page=2/)
    await expect(authedPage.getByText('Pag Cliente 11')).toBeVisible()
    await expect(authedPage.getByText('Pag Cliente 01')).toHaveCount(0)

    await authedPage.getByRole('button', { name: 'Buscar por nome ou celular…' }).click()
    await authedPage.getByRole('searchbox').fill('Cliente 03')
    await expect(authedPage).not.toHaveURL(/page=/)
    await expect(authedPage.getByText('Pag Cliente 03')).toBeVisible()
    await expect(authedPage.getByText('Pag Cliente 11')).toHaveCount(0)
  })
})
