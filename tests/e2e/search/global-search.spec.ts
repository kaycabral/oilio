import { expect, test } from '../fixtures'
import { seedCustomer, seedProduct, uniqueWhatsapp } from '../helpers/session'

test.describe('Busca geral (⌘K) e busca unificada do catálogo (#224)', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('Ctrl+K consulta preço e estoque por nome sem acento e por código', async ({
    org,
    authedPage,
  }) => {
    await seedProduct(org.orgId, {
      name: 'Tijolo cerâmico 8 furos',
      priceCents: 90,
      stock: 3200,
      sku: 'TIJ-08',
      unitIds: [org.unitIds[0]!],
    })
    await seedProduct(org.orgId, {
      name: 'Areia média',
      priceCents: 18000,
      stock: 7.5,
      measureUnit: 'm3',
      unitIds: [org.unitIds[0]!],
    })
    await seedCustomer(org.orgId, { name: 'Construtora Horizonte', mobile: uniqueWhatsapp() })

    await authedPage.goto('/dashboard')
    await expect(authedPage.getByRole('heading', { name: 'Painel' })).toBeVisible()
    const dialog = authedPage.getByRole('dialog', { name: 'Procurar' })
    await expect(async () => {
      await authedPage.keyboard.press('ControlOrMeta+k')
      await expect(dialog).toBeVisible({ timeout: 1000 })
    }).toPass()
    await authedPage.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await authedPage.getByRole('button', { name: 'Procurar' }).click()
    await expect(dialog).toBeVisible()

    const input = dialog.getByRole('combobox')
    await input.fill('ceramico')
    const tijolo = dialog.getByRole('option', { name: /Tijolo cerâmico 8 furos/ })
    await expect(tijolo).toContainText(/R\$\s*0,90 · Estoque 3200/)

    await input.fill('tij-08')
    await expect(tijolo).toBeVisible()

    await input.fill('areia')
    await expect(dialog.getByRole('option', { name: /Areia média/ })).toContainText(
      /R\$\s*180,00\/m³ · Estoque 7,5 m³/,
    )

    await input.fill('horizonte')
    await expect(dialog.getByRole('option', { name: /Construtora Horizonte/ })).toBeVisible()

    await input.fill('vendas')
    await dialog.getByRole('option', { name: 'Vendas' }).click()
    await expect(authedPage).toHaveURL(/\/orders/)
    await expect(dialog).toBeHidden()
  })

  test('catálogo encontra sem acento e por código', async ({ org, authedPage }) => {
    await seedProduct(org.orgId, {
      name: 'Tijolo cerâmico 8 furos',
      sku: 'TIJ-08',
      unitIds: [org.unitIds[0]!],
    })
    await seedProduct(org.orgId, { name: 'Brita 1', unitIds: [org.unitIds[0]!] })

    await authedPage.goto('/catalog?q=ceramico')
    await expect(authedPage.getByText('Tijolo cerâmico 8 furos')).toBeVisible()
    await expect(authedPage.getByText('Brita 1')).toBeHidden()

    await authedPage.goto('/catalog?q=tij-08')
    await expect(authedPage.getByText('Tijolo cerâmico 8 furos')).toBeVisible()
  })
})
