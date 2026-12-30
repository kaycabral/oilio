import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { rowRef, selectRows } from '../helpers/admin-db'
import { addCatalogItemToOrder } from '../helpers/orders'
import {
  readRow,
  seedClosedOrder,
  seedCustomer,
  seedOpenOrder,
  seedProduct,
} from '../helpers/session'

const FRAME = '#print-document'

async function printedText(page: Page): Promise<string> {
  await expect(page.locator(FRAME)).toBeAttached()
  const text = await page.frameLocator(FRAME).locator('body').textContent()
  return (text ?? '').replace(/[\u00a0\u202f]/g, ' ')
}

test.describe('Orçamento: imprimir a venda aberta', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('imprime sem criar link público', async ({ org, authedPage }) => {
    const customerId = await seedCustomer(org.orgId, {
      name: 'José Pereira',
      mobile: '5586999887766',
    })
    const orderId = await seedOpenOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId,
      attributedUserId: org.uid,
      totalCents: 45000,
    })
    await authedPage.goto(`/orders/${orderId}`)
    await authedPage.getByRole('button', { name: 'Imprimir orçamento' }).click()

    const text = await printedText(authedPage)
    expect(text).toMatch(/Orçamento #\d+/)
    expect(text).toContain('Cliente: José Pereira')
    expect(text).toContain('R$ 450,00')
    expect(text).toContain('sem valor fiscal')
    const row = await readRow('orders', rowRef(org.orgId, orderId))
    expect(row?.share_token).toBeNull()
    expect(row?.sent_at).toBeNull()
  })

  test('com alteração pendente, salva a venda e imprime o valor novo', async ({
    org,
    authedPage,
  }) => {
    const orderId = await seedOpenOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId: null,
      attributedUserId: org.uid,
      totalCents: 45000,
    })
    await authedPage.goto(`/orders/${orderId}`)
    await authedPage.getByLabel('Desconto', { exact: true }).fill('50,00')
    await authedPage.getByRole('button', { name: 'Imprimir orçamento' }).click()

    await expect(authedPage.getByText('Venda salva')).toBeVisible()
    expect(await printedText(authedPage)).toContain('R$ 400,00')
    const row = await readRow('orders', rowRef(org.orgId, orderId))
    expect(row?.discount_cents).toBe(5000)
    expect(row?.status).toBe('open')
  })

  test('venda nova é salva como aberta e impressa num clique só', async ({ org, authedPage }) => {
    await seedProduct(org.orgId, {
      name: 'Cimento CP-II',
      priceCents: 4000,
      unitId: org.unitIds[0],
    })
    await authedPage.goto('/orders/new')
    const print = authedPage.getByRole('button', { name: 'Imprimir orçamento' })
    await expect(print).toBeDisabled()
    await addCatalogItemToOrder(authedPage, 'Cimento CP-II')
    const printed = authedPage.waitForResponse(/\/api\/orders\/[^/]+\/print$/)
    await print.click()
    expect(await (await printed).text()).toContain('Cimento CP-II')

    await expect(authedPage).toHaveURL(/\/orders\/(?!new)[^/?]+$/)
    const orders = await selectRows('orders', { org_id: org.orgId })
    expect(orders.map((order) => order.status)).toEqual(['open'])
  })

  test('venda fechada aparece em Vendas e imprime recibo com a forma de pagamento', async ({
    org,
    authedPage,
  }) => {
    const orderId = await seedClosedOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId: null,
      attributedUserId: org.uid,
      totalCents: 45000,
    })
    await authedPage.goto('/dashboard')
    await authedPage.getByRole('link', { name: 'Vendas' }).first().click()
    await authedPage.locator(`a[href="/orders/${orderId}"]`).click()
    await authedPage.getByRole('button', { name: 'Imprimir recibo' }).waitFor()
    await expect(authedPage.getByRole('button', { name: 'Imprimir orçamento' })).toHaveCount(0)
    await authedPage.getByRole('button', { name: 'Imprimir recibo' }).click()

    const text = await printedText(authedPage)
    expect(text).toMatch(/Recibo #\d+/)
    expect(text).toContain('Forma de pagamento')
    expect(text).toContain('Não substitui a nota fiscal')
  })
})
