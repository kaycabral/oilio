import { expect, test } from '../fixtures'
import { nextBusinessDay } from '../helpers/date'
import { seedAppointment, seedCustomer, seedService, uniqueWhatsapp } from '../helpers/session'
import { AgendaPage } from '../pages'

test.describe('Agenda — atendimento atrasado', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('estender um atendimento mostra o conflito com o próximo cliente', async ({
    org,
    authedPage,
  }) => {
    const day = nextBusinessDay()
    const serviceId = await seedService(org.orgId, {
      name: 'Corte Atraso',
      durationMinutes: 30,
      priceCents: 5000,
    })
    const visit = async (name: string, start: string, end: string) => {
      const customerId = await seedCustomer(org.orgId, { name, mobile: uniqueWhatsapp() })
      await seedAppointment({
        orgId: org.orgId,
        unitId: org.unitIds[0]!,
        memberOperationId: org.memberOperationIds[0]!,
        customerId,
        serviceId,
        startAt: `${day}T${start}:00.000Z`,
        endAt: `${day}T${end}:00.000Z`,
        status: 'scheduled',
        servicePriceCentsSnapshot: 5000,
        serviceDurationMinutesSnapshot: 30,
      })
    }
    await visit('Cliente Atrasado', '15:00', '15:30')
    await visit('Cliente Seguinte', '15:30', '16:00')

    const agenda = new AgendaPage(authedPage)
    await agenda.goto(day)
    await expect(authedPage.getByText(/conflita com o próximo/)).toHaveCount(0)

    const start = await agenda.openWithAction(/Cliente Atrasado/, /Iniciar atendimento/)
    await start.getByRole('button', { name: /Iniciar atendimento/ }).click()
    await expect(start).toBeHidden()

    const dialog = await agenda.openWithAction(/Cliente Atrasado/, /Atrasou: \+15 min/)
    await dialog.getByRole('button', { name: /Atrasou: \+15 min/ }).click()
    await expect(dialog).toBeHidden()

    await expect(authedPage.getByText(/Atrasado: conflita com o próximo/)).toBeVisible()
    await expect(authedPage.getByRole('button', { name: /Cliente Seguinte/ })).toBeVisible()
  })
})
