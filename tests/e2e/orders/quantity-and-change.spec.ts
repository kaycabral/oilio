import { z } from 'zod'
import { expect, test } from '../fixtures'
import { selectRows } from '../helpers/admin-db'
import { addCatalogItemToOrder, saveOrderAndClose } from '../helpers/orders'
import { choosePaymentMethod } from '../helpers/select'
import { seedProduct } from '../helpers/session'

const OrderRowSchema = z.object({
  id: z.string(),
  status: z.string(),
  total_cents: z.number(),
  cash_received_cents: z.number().nullable(),
  items: z.array(z.object({ quantity: z.number() })),
})

async function ordersOf(orgId: string) {
  return (await selectRows('orders', { org_id: orgId })).map((o) => OrderRowSchema.parse(o))
}

test.describe('Comanda: quantidade editável e troco (#488)', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('edita a quantidade de um item lançado e fecha em dinheiro com troco', async ({
    org,
    authedPage,
  }) => {
    await seedProduct(org.orgId, {
      name: 'Pomada modeladora',
      priceCents: 3000,
      stock: 10,
      unitId: org.unitIds[0],
    })

    await authedPage.goto('/orders/new')
    await addCatalogItemToOrder(authedPage, 'Pomada modeladora')
    await saveOrderAndClose(authedPage)
    const savedId = (await ordersOf(org.orgId))[0]?.id ?? ''
    expect(savedId).not.toBe('')

    await authedPage.goto(`/orders/${savedId}`)
    const quantity = authedPage.getByRole('textbox', { name: 'Quantidade de Pomada modeladora' })
    await quantity.fill('3')
    await quantity.press('Enter')
    await expect(authedPage.getByText('3 × R$ 30,00')).toBeVisible()
    await expect(authedPage.getByText('R$ 90,00').first()).toBeVisible()

    await choosePaymentMethod(authedPage, 'cash')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()
    const dialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await dialog.getByRole('button', { name: 'R$ 100,00' }).click()
    await expect(dialog.getByRole('textbox', { name: 'Valor recebido em dinheiro' })).toHaveValue(
      '100,00',
    )
    await expect(dialog.getByText('R$ 10,00')).toBeVisible()
    await dialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()

    await expect
      .poll(async () =>
        (await ordersOf(org.orgId)).map((o) => ({
          status: o.status,
          total_cents: o.total_cents,
          cash_received_cents: o.cash_received_cents,
          items: o.items,
        })),
      )
      .toEqual([
        {
          status: 'closed',
          total_cents: 9000,
          cash_received_cents: 10000,
          items: [expect.objectContaining({ quantity: 3 })],
        },
      ])
  })
})
