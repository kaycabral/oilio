import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { readCatalogItem, seedProduct } from '../helpers/session'

const WATER_EAN = '7891000002001'

test.describe('checkout without internet', () => {
  test('keeps selling offline and records each sale once when back online', async ({
    authedPage: page,
    org,
  }) => {
    const unitId = org.unitIds[0]!
    await seedProduct(org.orgId, {
      name: 'Água Mineral 500ml',
      priceCents: 300,
      stock: 20,
      unitId,
      gtin14: `0${WATER_EAN}`,
    })

    await page.goto('/pos')
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await caches.match('/pos', { cacheName: 'oilio-pages-v1' })) !== undefined,
        ),
      )
      .toBe(true)

    await page.context().setOffline(true)
    await page.reload()
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    await expect(scan).toBeVisible()
    await expect(page.getByText(/Sem internet\. Pode continuar vendendo/)).toBeVisible()

    await scan.fill(`2*${WATER_EAN}`)
    await scan.press('Enter')
    await page.keyboard.press('F2')
    await scan.press('Enter')

    await expect(page.getByRole('heading', { name: 'Venda guardada' })).toBeVisible()
    await expect(page.getByText('1 venda aguardando envio.')).toBeVisible()

    const queued = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      `oilio:pos:offline-sales:${unitId}`,
    )
    expect(queued).not.toBeNull()

    await page.context().setOffline(false)
    await expect(page.getByText(/aguardando envio|Enviando/)).toHaveCount(0)

    const recorded = async () => {
      const { data } = await adminDb()
        .from('orders')
        .select('status, payment_method, total_cents, client_ref, offline_sold_at')
        .eq('org_id', org.orgId)
      return data ?? []
    }
    await expect.poll(async () => (await recorded()).length).toBe(1)
    const [sale] = await recorded()
    expect(sale).toMatchObject({ status: 'closed', payment_method: 'pix', total_cents: 600 })
    expect(sale?.client_ref).toBeTruthy()
    expect(sale?.offline_sold_at).toBeTruthy()

    await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), {
      key: `oilio:pos:offline-sales:${unitId}`,
      value: queued ?? '',
    })
    await page.reload()
    await expect(page.getByText(/aguardando envio|Enviando/)).toHaveCount(0)
    await expect
      .poll(() =>
        page.evaluate(
          (key) => window.localStorage.getItem(key),
          `oilio:pos:offline-sales:${unitId}`,
        ),
      )
      .toBeNull()
    expect(await recorded()).toHaveLength(1)
  })

  test('undoes a sale kept offline, and also when it had reached the server', async ({
    authedPage: page,
    org,
  }) => {
    const unitId = org.unitIds[0]!
    const key = `oilio:pos:offline-sales:${unitId}`
    const water = await seedProduct(org.orgId, {
      name: 'Água Mineral 500ml',
      priceCents: 300,
      stock: 20,
      unitId,
      gtin14: `0${WATER_EAN}`,
    })
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    const sell = async () => {
      await scan.fill(`2*${WATER_EAN}`)
      await scan.press('Enter')
      await page.keyboard.press('F2')
      await scan.press('Enter')
    }

    await page.goto('/pos')
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    await expect(scan).toBeVisible()
    await page.context().setOffline(true)
    await sell()
    await expect(page.getByRole('heading', { name: 'Venda guardada' })).toBeVisible()
    await page.getByRole('button', { name: 'Desfazer venda' }).click()
    await page.getByRole('button', { name: 'Confirmar: desfazer venda' }).click()
    await expect(page.getByText('Venda desfeita')).toBeVisible()
    await page.context().setOffline(false)
    await expect.poll(() => page.evaluate((k) => window.localStorage.getItem(k), key)).toBeNull()

    const orders = async () => {
      const { data } = await adminDb()
        .from('orders')
        .select('status, client_ref')
        .eq('org_id', org.orgId)
      return data ?? []
    }
    expect(await orders()).toEqual([])

    await sell()
    await expect(page.getByRole('heading', { name: 'Venda concluída' })).toBeVisible()
    const [recorded] = await orders()
    expect(recorded?.status).toBe('closed')
    const stockOf = () => readCatalogItem(org.orgId, water)
    expect(await stockOf()).toMatchObject({ unitStock: { [unitId]: 18 } })

    await page.evaluate(
      ({ k, ref }) =>
        window.localStorage.setItem(
          k,
          JSON.stringify([
            {
              clientRef: ref,
              lines: [{ productId: 'x', quantity: 2, displayedPriceCents: 300 }],
              paymentMethod: 'pix',
              soldAt: new Date().toISOString(),
              totalCents: 600,
              rejection: null,
              voided: true,
            },
          ]),
        ),
      { k: key, ref: recorded?.client_ref ?? '' },
    )
    await page.reload()
    await expect.poll(() => page.evaluate((k) => window.localStorage.getItem(k), key)).toBeNull()
    expect(await orders()).toEqual([{ status: 'cancelled', client_ref: recorded?.client_ref }])
    expect(await stockOf()).toMatchObject({ unitStock: { [unitId]: 20 } })
  })
})
