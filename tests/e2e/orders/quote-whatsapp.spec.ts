import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { expectNotFound } from '../helpers/not-found'
import { readRow, seedCustomer, seedOpenOrder } from '../helpers/session'

test.describe('Orçamento: venda aberta enviada pelo WhatsApp com link público (#226)', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('envia para o celular do cliente, não afirma que foi enviado e o link abre o orçamento sem login', async ({
    org,
    authedPage,
    browser,
  }) => {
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

    await authedPage
      .context()
      .route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (route) =>
        route.fulfill({ status: 200, contentType: 'text/plain', body: 'whatsapp' }),
      )
    await authedPage.goto(`/orders/${orderId}`)
    await expect(authedPage.getByText(/^#\d+$/).first()).toBeVisible()

    const popupPromise = authedPage.waitForEvent('popup')
    await authedPage.getByRole('button', { name: 'Enviar no WhatsApp' }).click()
    const popup = await popupPromise
    await popup.waitForURL(/wa\.me|api\.whatsapp\.com/)
    const wa = new URL(popup.url())
    expect(wa.pathname).toContain('5586999887766')
    const text = wa.searchParams.get('text') ?? ''
    expect(text).toContain('Olá, José!')
    expect(text).toMatch(/Total: R\$\s*450,00/)
    const link = /Ver orçamento: (\S+)/.exec(text)?.[1]
    expect(link).toMatch(/\/q\/[A-Za-z0-9_-]{22,}$/)

    await expect(authedPage.getByRole('button', { name: 'Enviar no WhatsApp' })).toBeEnabled()
    await expect(authedPage.getByText(/Enviado (hoje|ontem|há)/)).toHaveCount(0)
    const row = await readRow('orders', rowRef(org.orgId, orderId))
    expect(row?.sent_at).toBeNull()

    const anon = await browser.newContext()
    const page = await anon.newPage()
    await page.goto(new URL(link!).pathname)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText(/Orçamento #\d+/).first()).toBeVisible()
    await expect(page.getByText('Corte')).toBeVisible()
    await expect(page.getByText(/R\$\s*450,00/).first()).toBeVisible()
    await expect(page.getByText('José Pereira')).toBeHidden()
    await expect(page.getByText('Valores sujeitos a alteração.')).toBeVisible()

    await expectNotFound(page, '/q/tokenquenaoexisteemlugarnenhum')
    await anon.close()
  })

  test('venda sem cliente abre o WhatsApp para escolher o contato', async ({ org, authedPage }) => {
    const orderId = await seedOpenOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId: null,
      attributedUserId: org.uid,
    })
    await authedPage
      .context()
      .route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (route) =>
        route.fulfill({ status: 200, contentType: 'text/plain', body: 'whatsapp' }),
      )
    await authedPage.goto(`/orders/${orderId}`)
    const popupPromise = authedPage.waitForEvent('popup')
    await authedPage.getByRole('button', { name: 'Enviar no WhatsApp' }).click()
    const popup = await popupPromise
    await popup.waitForURL(/wa\.me|api\.whatsapp\.com/)
    const wa = new URL(popup.url())
    expect(wa.pathname.replace(/\//g, '')).toBe('')
    expect(wa.searchParams.get('text')).toContain('Olá!')
  })

  test('cliente trocado e não salvo: salva a venda e abre a conversa com o cliente novo', async ({
    org,
    authedPage,
  }) => {
    const first = await seedCustomer(org.orgId, { name: 'José Pereira', mobile: '5586999887766' })
    const second = await seedCustomer(org.orgId, { name: 'Maria Souza', mobile: '5586999885544' })
    const orderId = await seedOpenOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId: first,
      attributedUserId: org.uid,
    })
    await authedPage
      .context()
      .route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (route) =>
        route.fulfill({ status: 200, contentType: 'text/plain', body: 'whatsapp' }),
      )
    await authedPage.goto(`/orders/${orderId}`)
    const send = authedPage.getByRole('button', { name: 'Enviar no WhatsApp' })
    await authedPage.getByRole('button', { name: 'Remover cliente' }).click()
    await expect(send).toBeEnabled()
    await authedPage.getByRole('combobox', { name: 'Cliente' }).click()
    await authedPage.getByRole('option', { name: /Maria Souza/ }).click()

    const popupPromise = authedPage.waitForEvent('popup')
    await send.click()
    const popup = await popupPromise
    await popup.waitForURL(/wa\.me|api\.whatsapp\.com/)
    expect(new URL(popup.url()).pathname).toContain('5586999885544')
    const row = await readRow('orders', rowRef(org.orgId, orderId))
    expect(row?.customer_id).toBe(second)
  })
})
