import { expect, test } from '../fixtures'
import { choosePaymentMethod } from '../helpers/select'
import { seedAppointment, seedCustomer, seedService, uniqueWhatsapp } from '../helpers/session'
import { AgendaPage, UnitsPage } from '../pages'

test.describe('Avaliação no Google — fase 0 (#267)', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('configura o link na unidade e pede a avaliação ao fechar a venda', async ({
    org,
    authedPage,
  }) => {
    const mobile = uniqueWhatsapp()
    const serviceId = await seedService(org.orgId, { name: 'Corte', priceCents: 5000 })
    const customerId = await seedCustomer(org.orgId, { name: 'Ana Avaliação', mobile })
    await seedAppointment({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      memberOperationId: org.memberOperationIds[0]!,
      customerId,
      serviceId,
      startAt: '2026-09-08T17:00:00.000Z',
      endAt: '2026-09-08T17:30:00.000Z',
      status: 'scheduled',
      servicePriceCentsSnapshot: 5000,
      serviceDurationMinutesSnapshot: 30,
    })

    const units = new UnitsPage(authedPage)
    await units.gotoActive('Unidade 1')
    const link = units.field(/Link para avaliar/)
    await link.fill('https://exemplo.com/avaliar')
    await link.press('Enter')
    await expect(units.section().getByText(/Use um link do Google/)).toBeVisible()

    await link.fill('g.page/r/CabcE2E/review')
    await link.press('Enter')
    await expect(authedPage.getByText('Link de avaliação salvo').first()).toBeVisible()
    await expect(units.section().getByText('Ativo', { exact: true })).toBeVisible()
    await expect(link).toHaveValue('https://g.page/r/CabcE2E/review')

    const agenda = new AgendaPage(authedPage)
    await agenda.goto('2026-09-08')
    await agenda.finishAndCharge(/Ana Avaliação/)
    await expect(authedPage.getByRole('heading', { name: 'Ana Avaliação' })).toBeVisible()
    await expect(authedPage.getByRole('link', { name: /Pedir avaliação no Google/ })).toHaveCount(0)

    await choosePaymentMethod(authedPage, 'pix')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()
    const confirm = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await confirm.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()

    const ask = authedPage.getByRole('link', { name: /Pedir avaliação no Google/ })
    await expect(ask).toBeVisible()
    const href = (await ask.getAttribute('href')) ?? ''
    expect(href).toContain(`wa.me/${mobile}`)
    expect(decodeURIComponent(href)).toContain('https://g.page/r/CabcE2E/review')
    expect(decodeURIComponent(href)).toContain('Oi, Ana!')
  })
})
