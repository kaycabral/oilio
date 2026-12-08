import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { addCatalogItemToOrder } from '../helpers/orders'
import { chooseOption, choosePaymentMethod } from '../helpers/select'
import { readRow, seedProduct } from '../helpers/session'
import { totalUnitStock } from '../helpers/stock'

async function readStock(orgId: string, itemId: string): Promise<number> {
  const row = await readRow('catalog_items', rowRef(orgId, itemId))
  if (!row) throw new Error(`readStock: catalog item ${itemId} not found`)
  return totalUnitStock(row.unit_stock)
}

test.describe('Venda com quantidade decimal e unidade de medida (#223)', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('vende 2,5 m³ de areia: total proporcional e estoque baixa a fração exata', async ({
    org,
    authedPage,
  }) => {
    const productId = await seedProduct(org.orgId, {
      name: 'Areia média',
      priceCents: 18000,
      stock: 10,
      measureUnit: 'm3',
      unitIds: [org.unitIds[0]!],
    })

    await authedPage.goto('/orders/new')
    await expect(authedPage.getByRole('heading', { name: 'Venda avulsa' })).toBeVisible()

    await chooseOption(authedPage, 'Item do catálogo', 'Areia média')
    await expect(authedPage.getByText('Qtd. (m³)')).toBeVisible()
    await authedPage.getByRole('textbox', { name: 'Quantidade' }).fill('2,5')
    await authedPage.getByRole('button', { name: 'Adicionar item' }).click()

    await expect(authedPage.getByText('2,5 m³ × R$ 180,00')).toBeVisible()
    await expect(authedPage.getByText('R$ 450,00').first()).toBeVisible()

    await choosePaymentMethod(authedPage, 'cash')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()
    const dialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await dialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()

    expect(await readStock(org.orgId, productId)).toBe(7.5)
  })

  test('vende 1500 unidades (acima do antigo teto de 999)', async ({ org, authedPage }) => {
    const productId = await seedProduct(org.orgId, {
      name: 'Tijolo baiano',
      priceCents: 90,
      stock: 5000,
      unitIds: [org.unitIds[0]!],
    })

    await authedPage.goto('/orders/new')
    await chooseOption(authedPage, 'Item do catálogo', 'Tijolo baiano')
    await authedPage.getByRole('textbox', { name: 'Quantidade' }).fill('1500')
    await authedPage.getByRole('button', { name: 'Adicionar item' }).click()

    await expect(authedPage.getByText('R$ 1.350,00').first()).toBeVisible()

    await choosePaymentMethod(authedPage, 'pix')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()
    const dialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await dialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()

    expect(await readStock(org.orgId, productId)).toBe(3500)
  })

  test('barbearia: produto em unidade segue igual (sem unidade exibida)', async ({
    org,
    authedPage,
  }) => {
    await seedProduct(org.orgId, {
      name: 'Pomada modeladora',
      priceCents: 3000,
      stock: 10,
      unitIds: [org.unitIds[0]!],
    })
    await authedPage.goto('/orders/new')
    await addCatalogItemToOrder(authedPage, 'Pomada modeladora')
    await expect(authedPage.getByText('1 × R$ 30,00')).toBeVisible()
    await expect(authedPage.getByText('Qtd.', { exact: true })).toBeVisible()
  })
})
