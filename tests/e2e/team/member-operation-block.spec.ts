import { expect, test } from '../fixtures'
import { AgendaPage, MemberOperationsPage } from '../pages'

test.describe('Equipe — bloqueios do profissional (#1082)', { tag: '@critical' }, () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
      hasBusinessHours: true,
      slotMinutes: 30,
    },
  })

  test('render + empty state na seção de bloqueios do profissional', async ({
    org,
    authedPage,
  }) => {
    const pros = new MemberOperationsPage(authedPage)
    await pros.gotoById(org.memberOperationIds[0]!)
    await expect(
      authedPage.getByRole('heading', { name: 'Bloqueios do profissional' }),
    ).toBeVisible()
    await expect(
      authedPage
        .getByRole('region', { name: 'Bloqueios do profissional' })
        .getByText('Nenhum bloqueio cadastrado'),
    ).toBeVisible()
  })

  test('criar pelo fluxo real → reflete na agenda (coluna do pro) → editar → excluir', async ({
    org,
    authedPage,
  }) => {
    authedPage.on('dialog', (d) => d.accept())
    const ts = Date.now().toString()
    const reason = `Folga ${ts}`
    const edited = `${reason} Editado`
    const section = authedPage.getByRole('region', { name: 'Bloqueios do profissional' })
    const pros = new MemberOperationsPage(authedPage)

    await pros.gotoById(org.memberOperationIds[0]!)

    await section.getByRole('button', { name: 'Novo bloqueio' }).click()
    await authedPage.getByRole('dialog').locator('input[name="reason"]').fill(reason)
    await authedPage.getByRole('dialog').getByRole('button', { name: 'Criar' }).click()
    await expect(section.getByText(reason, { exact: true })).toBeVisible({ timeout: 5000 })

    const agenda = new AgendaPage(authedPage)
    await agenda.goto('2026-08-10')
    await expect(authedPage.getByText(reason).first()).toBeVisible({ timeout: 5000 })

    await pros.gotoById(org.memberOperationIds[0]!)
    await section.locator('li', { hasText: reason }).getByRole('button', { name: 'Editar' }).click()
    await authedPage.getByRole('dialog').locator('input[name="reason"]').fill(edited)
    await authedPage.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await expect(section.getByText(edited, { exact: true })).toBeVisible({ timeout: 5000 })

    await section
      .locator('li', { hasText: edited })
      .getByRole('button', { name: 'Excluir' })
      .click()
    await expect(section.getByText(edited, { exact: true })).toBeHidden({ timeout: 5000 })
  })
})
