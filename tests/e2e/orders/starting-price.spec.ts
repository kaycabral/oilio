import { z } from 'zod'
import { expect, test } from '../fixtures'
import { selectRows } from '../helpers/admin-db'
import { addCatalogItemToOrder } from '../helpers/orders'
import { choosePaymentMethod } from '../helpers/select'
import { seedService } from '../helpers/session'

const ClosedOrderSchema = z.object({
  status: z.string(),
  total_cents: z.number(),
  items: z.array(
    z.object({
      unitPriceCents: z.number(),
      startingPriceCents: z.number(),
      priceConfirmed: z.boolean(),
    }),
  ),
})

test.describe('Preço "a partir de" (#173)', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('a venda só fecha com o valor final, nunca abaixo do mínimo', async ({
    org,
    authedPage,
  }) => {
    await seedService(org.orgId, {
      name: 'Polimento',
      priceCents: 20000,
      priceVisibility: 'starting_at',
      unitId: org.unitIds[0],
    })

    await authedPage.goto('/orders/new')
    await addCatalogItemToOrder(authedPage, 'Polimento')
    const row = authedPage.getByRole('listitem').filter({ hasText: 'Polimento' })
    await expect(row.getByText('Definir valor')).toBeVisible()
    await expect(row.getByText('a partir de R$ 200,00')).toBeVisible()

    await choosePaymentMethod(authedPage, 'cash')
    const close = authedPage.getByRole('button', { name: /Fechar venda/ })
    await expect(close).toBeDisabled()

    const finalPrice = row.getByRole('textbox', { name: 'Valor final de Polimento' })
    await finalPrice.fill('150,00')
    await expect(row.getByText('Mínimo R$ 200,00')).toBeVisible()
    await expect(close).toBeDisabled()

    await finalPrice.fill('320,00')
    await expect(row.getByText('Definir valor')).toBeHidden()
    await close.click()
    const confirmDialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await confirmDialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()

    await expect
      .poll(async () =>
        (await selectRows('orders', { org_id: org.orgId })).map((o) => ClosedOrderSchema.parse(o)),
      )
      .toEqual([
        {
          status: 'closed',
          total_cents: 32000,
          items: [
            expect.objectContaining({
              unitPriceCents: 32000,
              startingPriceCents: 20000,
              priceConfirmed: true,
            }),
          ],
        },
      ])
  })
})
