import { expect, test } from '../fixtures'
import { seedFiscalUnit } from '../helpers/fiscal'
import { fillCatalogName } from '../helpers/forms'
import { seedCatalogItem } from '../helpers/session'
import { FiscalSettingsPage } from '../pages'

test.describe('NCM obrigatório quando a empresa emite nota', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('sem NFC-e o produto salva sem NCM', async ({ authedPage }) => {
    await authedPage.goto('/catalog?new=product')
    await authedPage.locator('input[name="priceCents"]').fill('10,00')
    await fillCatalogName(authedPage, 'Parafuso sem nota')
    await authedPage.getByRole('button', { name: 'Criar' }).click()
    await authedPage.waitForURL(/\/catalog$/)
    await expect(authedPage.getByText('Parafuso sem nota', { exact: true })).toBeVisible()
  })

  test('com NFC-e ligada pede o NCM e o checklist aponta os produtos sem ele', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    await seedCatalogItem(org.orgId, { kind: 'product', name: 'Prego antigo', unitId })

    await authedPage.goto('/catalog?new=product')
    await expect(authedPage.locator('input[name="ncm"]')).toHaveAttribute(
      'placeholder',
      'Obrigatório: a empresa emite nota fiscal',
    )
    await authedPage.locator('input[name="priceCents"]').fill('10,00')
    await fillCatalogName(authedPage, 'Parafuso novo')
    await authedPage.getByRole('button', { name: 'Criar' }).click()
    await expect(
      authedPage.getByText('Informe o NCM: esta empresa emite nota fiscal de produtos'),
    ).toBeVisible()

    await authedPage.locator('input[name="ncm"]').fill('73181500')
    await authedPage.getByRole('button', { name: 'Criar' }).click()
    await authedPage.waitForURL(/\/catalog$/)
    await expect(authedPage.getByText('Parafuso novo', { exact: true })).toBeVisible()

    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    await expect(
      authedPage.getByText('1 produto sem NCM não sai na nota. A contabilidade informa o código.'),
    ).toBeVisible()
    await authedPage.getByRole('link', { name: 'Ver produtos' }).click()
    await authedPage.waitForURL(/status=no-ncm/)
    await expect(authedPage.getByText('Prego antigo', { exact: true })).toBeVisible()
    await expect(authedPage.getByText('Parafuso novo', { exact: true })).toHaveCount(0)
  })
})
