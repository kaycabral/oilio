import { expect, test } from '../fixtures'
import { addDays, nextBusinessDay, nextWeekday } from '../helpers/date'
import { chooseOption, chooseOptionByIndex } from '../helpers/select'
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
    const day = nextBusinessDay()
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

    const again = await agenda.openAppointmentDialog(/Cliente Recepcao/)
    await expect(again.getByText(/aguardando cobrança/)).toBeVisible()
    await expect(again.getByRole('button', { name: 'Cobrar', exact: true })).toHaveCount(0)
  })
})

test.describe('Atalho global — agendamento retroativo', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
      allowRetroactiveAppointments: true,
    },
  })

  test('agendamento passado criado pelo atalho global vai pra finalizar e cobrar', async ({
    org,
    authedPage,
  }) => {
    await seedService(org.orgId, {
      name: 'Corte Retroativo',
      durationMinutes: 30,
      priceCents: 5000,
    })
    const customerName = `Cliente Retroativo ${Date.now()}`
    await seedCustomer(org.orgId, { name: customerName, mobile: uniqueWhatsapp() })
    const day = addDays(nextWeekday('Wed'), -14)

    const agenda = new AgendaPage(authedPage)
    await agenda.goto()
    await authedPage.getByRole('button', { name: 'Novo em Agenda' }).click()
    const dialog = agenda.newAppointmentDialog()
    await expect(dialog).toBeVisible()

    await chooseOption(dialog, 'Serviço', 'Corte Retroativo')
    await chooseOptionByIndex(dialog, 'Profissional', 0)
    await chooseOption(dialog, 'Cliente', customerName)
    await dialog.locator('input[name="date"]').fill(day)
    await chooseOption(dialog, 'Início', '10:00')
    await dialog.getByRole('button', { name: /^Agendar$/ }).click()

    await expect(authedPage).toHaveURL(/\/orders\/(?!new\b)[^/?]+/)
    await expect(authedPage.getByRole('heading', { name: customerName })).toBeVisible()

    await authedPage.keyboard.press('Escape')
    await agenda.goto(day)
    await agenda.openWithAction(customerName, 'Cobrar')
  })
})
