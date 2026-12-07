import { expect, test } from '../fixtures'
import { rowRef, selectRows } from '../helpers/admin-db'
import { addCatalogItemToOrder } from '../helpers/orders'
import { readRow, seedProduct } from '../helpers/session'

test.describe('Desconto em percentual no total da venda (#225)', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('10% continua 10% quando os itens mudam; R$ segue fixo', async ({ org, authedPage }) => {
    await seedProduct(org.orgId, {
      name: 'Cimento CP-II',
      priceCents: 4000,
      unitIds: [org.unitIds[0]!],
    })
    await seedProduct(org.orgId, {
      name: 'Cal hidratada',
      priceCents: 1000,
      unitIds: [org.unitIds[0]!],
    })

    await authedPage.goto('/orders/new')
    await addCatalogItemToOrder(authedPage, 'Cimento CP-II')

    await authedPage.getByRole('radio', { name: '%' }).click()
    await authedPage.getByLabel('Desconto', { exact: true }).fill('10')
    await expect(authedPage.getByText('Desconto (10%)')).toBeVisible()
    await expect(authedPage.getByText(/-\s*R\$\s*4,00/)).toBeVisible()

    await authedPage.getByRole('button', { name: 'Salvar' }).click()
    await expect
      .poll(async () => (await selectRows('orders', { org_id: org.orgId })).length)
      .toBe(1)
    const [saved] = await selectRows('orders', { org_id: org.orgId })
    const orderId = String(saved!.id)
    expect([saved!.discount_percent, saved!.discount_cents]).toEqual([10, 400])
    await authedPage.goto(`/orders/${orderId}`)

    await addCatalogItemToOrder(authedPage, 'Cal hidratada')
    await expect(authedPage.getByText(/-\s*R\$\s*5,00/)).toBeVisible()
    await authedPage.getByRole('button', { name: 'Salvar' }).click()

    await expect
      .poll(async () => {
        const row = await readRow('orders', rowRef(org.orgId, orderId))
        return row ? [row.discount_percent, row.discount_cents, row.total_cents] : null
      })
      .toEqual([10, 500, 4500])

    await authedPage.reload()
    await expect(authedPage.getByText('Desconto (10%)')).toBeVisible()
    await expect(authedPage.getByLabel('Desconto', { exact: true })).toHaveValue('10')

    await authedPage.getByRole('radio', { name: 'R$' }).click()
    await authedPage.getByLabel('Desconto', { exact: true }).fill('3,00')
    await authedPage.getByRole('button', { name: 'Salvar' }).click()
    await expect
      .poll(async () => {
        const row = await readRow('orders', rowRef(org.orgId, orderId))
        return row ? [row.discount_percent, row.discount_cents, row.total_cents] : null
      })
      .toEqual([null, 300, 4700])
  })

  test('percentual acima de 100 mostra erro e bloqueia o salvar', async ({ org, authedPage }) => {
    await seedProduct(org.orgId, { name: 'Brita 1', priceCents: 5000, unitIds: [org.unitIds[0]!] })
    await authedPage.goto('/orders/new')
    await addCatalogItemToOrder(authedPage, 'Brita 1')
    await authedPage.getByRole('radio', { name: '%' }).click()
    await authedPage.getByLabel('Desconto', { exact: true }).fill('120')
    await expect(authedPage.getByText('Percentual inválido (de 0 a 100)')).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Salvar' })).toBeDisabled()
  })
})
