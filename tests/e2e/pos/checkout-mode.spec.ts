import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { readCatalogItem, seedProduct } from '../helpers/session'

const MILK_EAN = '7891000001004'
const CHEESE_LABEL = '2000020049902'

test.describe('checkout mode (caixa)', () => {
  test('scans, searches, takes cash and closes the sale with stock out', async ({
    authedPage: page,
    org,
  }) => {
    const unitId = org.unitIds[0]!
    const milk = await seedProduct(org.orgId, {
      name: 'Leite Integral 1L',
      priceCents: 549,
      stock: 10,
      unitId,
      gtin14: `0${MILK_EAN}`,
    })
    const bread = await seedProduct(org.orgId, {
      name: 'Pão Francês',
      priceCents: 1690,
      stock: 5,
      unitId,
      measureUnit: 'kg',
      sku: '00001',
    })

    await page.goto('/orders?status=open')
    await page.getByRole('radio', { name: 'Caixa' }).click()
    await expect(page).toHaveURL(/\/pos$/)
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    await expect(scan).toBeFocused()
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)

    await scan.fill(`3*${MILK_EAN}`)
    await scan.press('Enter')
    await scan.fill('0,5*pao')
    await expect(page.getByRole('option', { name: /Pão Francês/ })).toBeVisible()
    await scan.press('Enter')
    await scan.fill('7890000000000')
    await scan.press('Enter')
    await expect(page.getByRole('status')).toContainText('não está no catálogo')

    const cart = page.getByRole('list', { name: 'Itens da venda' })
    await expect(cart.getByRole('listitem')).toHaveCount(2)
    const payment = page.getByRole('complementary', { name: 'Pagamento' })
    await expect(payment).toContainText('R$ 24,92')

    await page.keyboard.press('F1')
    await payment.getByRole('button', { name: 'R$ 50,00' }).click()
    await expect(payment).toContainText('R$ 25,08')
    await scan.press('Enter')

    await expect(page.getByRole('heading', { name: 'Venda concluída' })).toBeVisible()
    const receipt = page.waitForResponse(/\/api\/orders\/[^/]+\/print$/)
    await page.getByRole('button', { name: 'Imprimir recibo' }).click()
    expect(await (await receipt).text()).toContain('Recibo #')
    await expect(page.getByText('R$ 25,08')).toBeVisible()

    const { data: orders } = await adminDb()
      .from('orders')
      .select('status, payment_method, total_cents')
      .eq('org_id', org.orgId)
    expect(orders).toEqual([{ status: 'closed', payment_method: 'cash', total_cents: 2492 }])

    const milkAfter = await readCatalogItem(org.orgId, milk)
    const breadAfter = await readCatalogItem(org.orgId, bread)
    expect(milkAfter && 'unitStock' in milkAfter ? milkAfter.unitStock[unitId] : null).toBe(7)
    expect(breadAfter && 'unitStock' in breadAfter ? breadAfter.unitStock[unitId] : null).toBe(4.5)
  })

  test('charges the price printed on a scale label', async ({ authedPage: page, org }) => {
    await seedProduct(org.orgId, {
      name: 'Queijo Parmesão',
      priceCents: 12990,
      stock: 5,
      unitId: org.unitIds[0]!,
      measureUnit: 'kg',
      sku: '00002',
    })

    await page.goto('/pos')
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    await scan.fill(CHEESE_LABEL)
    await scan.press('Enter')

    const payment = page.getByRole('complementary', { name: 'Pagamento' })
    await expect(payment).toContainText('R$ 49,90')
    await page.keyboard.press('F1')
    await payment.getByRole('button', { name: 'R$ 50,00' }).click()
    await scan.press('Enter')
    await expect(page.getByRole('heading', { name: 'Venda concluída' })).toBeVisible()

    const { data: orders } = await adminDb()
      .from('orders')
      .select('status, total_cents')
      .eq('org_id', org.orgId)
    expect(orders).toEqual([{ status: 'closed', total_cents: 4990 }])
  })

  test('a price that dropped is confirmed before it is charged', async ({
    authedPage: page,
    org,
  }) => {
    const milk = await seedProduct(org.orgId, {
      name: 'Leite Integral 1L',
      priceCents: 549,
      stock: 10,
      unitId: org.unitIds[0]!,
      gtin14: `0${MILK_EAN}`,
    })
    const orders = () =>
      adminDb().from('orders').select('total_cents').eq('org_id', org.orgId).eq('status', 'closed')

    await page.goto('/pos')
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    await scan.fill(MILK_EAN)
    await scan.press('Enter')
    const payment = page.getByRole('complementary', { name: 'Pagamento' })
    await expect(payment).toContainText('R$ 5,49')

    const { error } = await adminDb()
      .from('catalog_items')
      .update({ price_cents: 499 })
      .eq('org_id', org.orgId)
      .eq('id', milk)
    expect(error).toBeNull()

    await page.keyboard.press('F2')
    await scan.press('Enter')
    await expect(page.getByRole('status')).toContainText('O total mudou')
    await expect(payment).toContainText('R$ 4,99')
    expect((await orders()).data).toEqual([])

    await scan.press('Enter')
    await expect(page.getByRole('heading', { name: 'Venda concluída' })).toBeVisible()
    expect((await orders()).data).toEqual([{ total_cents: 499 }])
  })
})
