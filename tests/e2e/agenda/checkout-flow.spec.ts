import { expect, test } from '../fixtures'
import {
  seedAppointment,
  seedCustomer,
  seedService,
  setMembershipRole,
  uniqueWhatsapp,
  type SeededOrg,
} from '../helpers/session'
import { AgendaPage } from '../pages'

const PAST_DAY = '2026-09-08'

function nextWeekday(): string {
  const day = new Date()
  do {
    day.setUTCDate(day.getUTCDate() + 1)
  } while (day.getUTCDay() === 0 || day.getUTCDay() === 6)
  return day.toISOString().slice(0, 10)
}

async function seedVisit(org: SeededOrg, customerName: string, day: string): Promise<void> {
  const serviceId = await seedService(org.orgId, {
    name: `Corte ${customerName}`,
    durationMinutes: 30,
    priceCents: 5000,
  })
  const customerId = await seedCustomer(org.orgId, {
    name: customerName,
    mobile: uniqueWhatsapp(),
  })
  await seedAppointment({
    orgId: org.orgId,
    unitId: org.unitIds[0]!,
    memberOperationId: org.memberOperationIds[0]!,
    customerId,
    serviceId,
    startAt: `${day}T15:00:00.000Z`,
    endAt: `${day}T15:30:00.000Z`,
    status: 'scheduled',
    servicePriceCentsSnapshot: 5000,
    serviceDurationMinutesSnapshot: 30,
  })
}

test.describe('Agenda — atender e cobrar sem sair da agenda', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('iniciar atendimento mantém a recepção na agenda', async ({ org, authedPage }) => {
    const day = nextWeekday()
    await seedVisit(org, 'Cliente Inicio', day)
    const agenda = new AgendaPage(authedPage)
    await agenda.goto(day)

    const dialog = await agenda.openWithAction(/Cliente Inicio/, /Iniciar atendimento/)
    await dialog.getByRole('button', { name: /Iniciar atendimento/ }).click()

    await expect(dialog).toBeHidden()
    await expect(authedPage).toHaveURL(/\/agenda/)
    const reopened = await agenda.openWithAction(/Cliente Inicio/, /Finalizar e cobrar/)
    await expect(reopened.getByRole('button', { name: /Finalizar, cobrar depois/ })).toBeVisible()
  })

  test('atendimento passado e não pago aparece como a cobrar, e fechar a venda volta pra agenda', async ({
    org,
    authedPage,
  }) => {
    await seedVisit(org, 'Cliente Pendente', PAST_DAY)
    const agenda = new AgendaPage(authedPage)
    await agenda.goto(PAST_DAY)

    await expect(authedPage.getByRole('button', { name: '1 a cobrar' })).toBeVisible()

    await agenda.finishAndCharge(/Cliente Pendente/)
    await expect(authedPage.getByRole('heading', { name: 'Cliente Pendente' })).toBeVisible()

    await authedPage.keyboard.press('Escape')
    await expect(authedPage).toHaveURL(/\/agenda/)
    await expect(authedPage.getByRole('button', { name: '1 a cobrar' })).toBeVisible()

    await agenda.openWithAction(/Cliente Pendente/, 'Cobrar')
  })

  test('recepção sem permissão de fechar vendas finaliza mas não cobra', async ({
    org,
    authedPage,
  }) => {
    await setMembershipRole(`${org.orgId}_${org.uid}`, 'receptionist')
    await seedVisit(org, 'Cliente Recepcao', PAST_DAY)
    const agenda = new AgendaPage(authedPage)
    await agenda.goto(PAST_DAY)

    const dialog = await agenda.openWithAction(/Cliente Recepcao/, /Finalizar atendimento/)
    await expect(dialog.getByRole('button', { name: /Finalizar e cobrar/ })).toHaveCount(0)
    await dialog.getByRole('button', { name: /Finalizar atendimento/ }).click()
    await expect(dialog).toBeHidden()

    const again = agenda.editAppointmentDialog()
    await expect(async () => {
      if (await again.isVisible()) await authedPage.keyboard.press('Escape')
      await expect(again).toBeHidden({ timeout: 2000 })
      await agenda.appointmentCard(/Cliente Recepcao/).click()
      await expect(again.getByText(/aguardando cobrança/)).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20_000 })
    await expect(again.getByRole('button', { name: 'Cobrar', exact: true })).toHaveCount(0)
  })
})
