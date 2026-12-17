import { expect, test } from '../fixtures'
import { seedAuthUser, seedMembershipFor, seedService } from '../helpers/session'
import { openMember, teamRow } from '../helpers/team'
import { MemberOperationsPage } from '../pages'

test.describe('Equipe — detalhe do membro (#1085)', { tag: '@critical' }, () => {
  test.describe('membro profissional', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 1 } })

    test('lista abre o diálogo do membro; profissional mostra campos operacionais; identidade read-only no topo', async ({
      org,
      authedPage,
    }) => {
      const proUid = `e2e-prof-user-${org.memberOperationIds[0]!}`

      await authedPage.goto('/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()
      await expect(teamRow(authedPage, 'Profissional 1')).toContainText('Ativo')
      await openMember(authedPage, 'Profissional 1')

      const pros = new MemberOperationsPage(authedPage)
      const dialog = pros.dialog()

      await expect(pros.roleRadio('Profissional')).toBeChecked()
      await expect(dialog.getByRole('group', { name: 'Comissão padrão' })).toBeVisible()
      await expect(pros.multiSelect('Atende em')).toBeVisible()
      await expect(dialog.getByRole('link', { name: 'Folgas e bloqueios' })).toHaveAttribute(
        'href',
        `/team/${proUid}`,
      )

      await expect(pros.dialogTitle()).toHaveText('Profissional 1')
      await expect(pros.dialogWhatsapp()).toHaveText(/^\(\d{2}\) \d{5}-\d{4}$/)
      await expect(dialog.locator('input[name="name"]')).toHaveCount(0)
      await expect(dialog.locator('input[name="whatsapp"]')).toHaveCount(0)
      await expect(dialog.locator('input[name="email"]')).toHaveCount(0)
    })

    test('editar campos operacionais (comissão + serviço) com um Salvar reflete', async ({
      org,
      authedPage,
    }) => {
      await seedService(org.orgId, {
        name: 'Corte Detalhe',
        publicVisible: true,
        unitId: org.unitIds[0],
      })

      const pros = new MemberOperationsPage(authedPage)
      const dialog = await pros.openMember('Profissional 1')

      const defaultKind = (d: typeof dialog) =>
        d.getByRole('radiogroup', { name: 'Tipo de comissão', exact: true })
      await defaultKind(dialog).getByRole('radio', { name: '%', exact: true }).click()
      await dialog.locator('input[name="commissionValue"]').fill('40')
      await pros.toggleOptions('Serviços', ['Corte Detalhe'])
      await dialog.getByRole('textbox', { name: 'Corte Detalhe', exact: true }).fill('60')
      await pros.saveButton().click()
      await expect(authedPage.getByText('Membro atualizado')).toBeVisible()

      const reopened = await pros.openMember('Profissional 1')
      await expect(
        defaultKind(reopened).getByRole('radio', { name: '%', exact: true }),
      ).toBeChecked()
      await expect(reopened.locator('input[name="commissionValue"]')).toHaveValue('40')
      await expect(pros.multiSelect('Serviços')).toHaveValue(/Corte Detalhe/)
      await expect(
        reopened.getByRole('textbox', { name: 'Corte Detalhe', exact: true }),
      ).toHaveValue('60')
    })
  })

  test.describe('membro não-profissional (AC-03)', () => {
    test('diálogo mostra papel + Salvar, sem campos operacionais; detalhe redireciona', async ({
      org,
      authedPage,
    }) => {
      const member = await seedAuthUser()
      await seedMembershipFor(org.orgId, member.uid, { role: 'receptionist' })

      const pros = new MemberOperationsPage(authedPage)
      const dialog = await pros.openMember('E2E Invitee')

      await expect(pros.roleRadio('Recepção')).toBeChecked()
      await expect(pros.multiSelect('Acesso às unidades')).toBeVisible()
      await expect(dialog.getByRole('group', { name: 'Comissão padrão' })).toHaveCount(0)
      await expect(pros.saveButton()).toBeVisible()

      await pros.gotoByUserId(member.uid)
      await expect(authedPage).toHaveURL(/#settings\/team$/)
    })
  })

  test.describe('owner não-editável (refino A)', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 1 } })

    test('owner não tem ações na lista e seu detalhe redireciona', async ({ org, authedPage }) => {
      await authedPage.goto('/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()

      const ownerRow = teamRow(authedPage, '(você)')
      await expect(ownerRow).toBeVisible()
      await expect(ownerRow.getByRole('button', { name: /^Editar/ })).toHaveCount(0)
      await expect(
        teamRow(authedPage, 'Profissional 1').getByRole('button', {
          name: 'Ações de Profissional 1',
        }),
      ).toBeVisible()

      const pros = new MemberOperationsPage(authedPage)
      await pros.gotoByUserId(org.uid)
      await expect(authedPage).toHaveURL(/#settings\/team$/)
    })
  })

  test.describe('baseline — só o owner (#17)', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

    test('render + owner sem Editar; detalhe do owner redireciona', async ({ org, authedPage }) => {
      await authedPage.goto('/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()
      await expect(authedPage.getByRole('button', { name: /^Editar/ })).toHaveCount(0)

      const pros = new MemberOperationsPage(authedPage)
      await pros.gotoByUserId(org.uid)
      await expect(authedPage).toHaveURL(/#settings\/team$/)
    })
  })
})
