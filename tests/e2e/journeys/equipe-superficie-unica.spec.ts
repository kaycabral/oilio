import { defaultPermissionsForRole, membershipDocId, roleDescription } from '@/domain'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { expectNotFound } from '../helpers/not-found'
import {
  readMemberOperationByUserId,
  readRow,
  seedAuthUser,
  seedInvite,
  seedMembershipFor,
  seedService,
  uniqueWhatsapp,
} from '../helpers/session'
import { openMember, teamRow } from '../helpers/team'
import { MemberOperationsPage } from '../pages'

test.describe('Equipe como superfície única — DoD (#1084 · 0037)', () => {
  test.describe('Cenário 1 — editar profissional pelo /team', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 1 } })

    test('diálogo do membro edita campos operacionais com um Salvar; identidade read-only; /memberOperations não existe', async ({
      org,
      authedPage,
    }) => {
      const pros = new MemberOperationsPage(authedPage)

      await authedPage.goto('/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()
      await openMember(authedPage, 'Profissional 1')

      const dialog = pros.dialog()
      await expect(pros.roleRadio('Profissional')).toBeChecked()
      await expect(dialog.getByRole('group', { name: 'Comissão padrão' })).toBeVisible()
      await expect(pros.multiSelect('Atende em')).toBeVisible()

      await expect(pros.dialogTitle()).toHaveText('Profissional 1')
      await expect(pros.dialogWhatsapp()).toHaveText(/^\(\d{2}\) \d{5}-\d{4}$/)
      await expect(dialog.locator('input[name="name"]')).toHaveCount(0)
      await expect(dialog.locator('input[name="whatsapp"]')).toHaveCount(0)
      await expect(dialog.locator('input[name="email"]')).toHaveCount(0)

      await seedService(org.orgId, {
        name: 'Corte Jornada',
        publicVisible: true,
        unitId: org.unitIds[0],
      })
      const editing = await pros.openMember('Profissional 1')
      await editing
        .getByRole('radiogroup', { name: 'Tipo de comissão', exact: true })
        .getByRole('radio', { name: '%', exact: true })
        .click()
      await editing.locator('input[name="commissionValue"]').fill('35')
      await pros.toggleOptions('Serviços', ['Corte Jornada'])
      await pros.saveButton().click()
      await expect(authedPage.getByText('Membro atualizado')).toBeVisible()

      const reopened = await pros.openMember('Profissional 1')
      await expect(reopened.locator('input[name="commissionValue"]')).toHaveValue('35')

      await expectNotFound(authedPage, `/memberOperations/${org.memberOperationIds[0]!}`)
    })
  })

  test.describe('Cenário 2 — role-edit →memberOperation materializa', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

    test('owner muda receptionist→memberOperation: projeção materializa, permissões re-derivam, operável ao completar', async ({
      org,
      authedPage,
    }) => {
      const member = await seedAuthUser()
      await seedMembershipFor(org.orgId, member.uid, { role: 'receptionist' })

      expect(await readMemberOperationByUserId(org.orgId, member.uid)).toBeNull()

      const pros = new MemberOperationsPage(authedPage)
      await pros.openMember('E2E Invitee')
      await expect(pros.roleRadio('Recepção')).toBeChecked()

      await pros.roleRadio('Profissional').click()
      await pros.saveButton().click()
      await expect(authedPage.getByText('Membro atualizado')).toBeVisible()

      await expect
        .poll(
          async () => (await readMemberOperationByUserId(org.orgId, member.uid))?.operationalStatus,
        )
        .toBe('incomplete')

      const membership = await readRow(
        'memberships',
        rowRef(org.orgId, membershipDocId(org.orgId, member.uid)),
      )
      expect(membership?.role).toBe('member_operator')
      expect(membership?.permissions).toEqual(defaultPermissionsForRole('member_operator'))

      await seedService(org.orgId, {
        name: 'Corte Materializado',
        publicVisible: true,
        unitId: org.unitIds[0],
      })
      await pros.openMember('E2E Invitee')
      await pros.toggleOptions('Serviços', ['Corte Materializado'])
      await pros.saveButton().click()
      await expect(authedPage.getByText('Membro atualizado').first()).toBeVisible()

      await expect
        .poll(
          async () => (await readMemberOperationByUserId(org.orgId, member.uid))?.operationalStatus,
        )
        .toBe('operational')
    })
  })

  test.describe('Cenário 3 — role-edit memberOperation→outro desativa', () => {
    test.use({
      orgInput: {
        unitCount: 1,
        memberOperationCount: 1,
        memberOperationOperationalStatus: 'operational',
      },
    })

    test('owner muda memberOperation→receptionist: projeção desativa (sai da agenda, não deleta); sem órfã operável', async ({
      org,
      authedPage,
    }) => {
      const proUid = `e2e-prof-user-${org.memberOperationIds[0]!}`

      expect((await readMemberOperationByUserId(org.orgId, proUid))?.operationalStatus).toBe(
        'operational',
      )

      const pros = new MemberOperationsPage(authedPage)
      await pros.openMember('Profissional 1')
      await expect(pros.roleRadio('Profissional')).toBeChecked()

      await pros.roleRadio('Recepção').click()
      await pros.saveButton().click()

      await expect
        .poll(
          async () =>
            (await readRow('memberships', rowRef(org.orgId, membershipDocId(org.orgId, proUid))))
              ?.role,
        )
        .toBe('receptionist')
      expect(await readMemberOperationByUserId(org.orgId, proUid)).not.toBeNull()

      const membership = await readRow(
        'memberships',
        rowRef(org.orgId, membershipDocId(org.orgId, proUid)),
      )
      expect(membership?.role).toBe('receptionist')
      expect(membership?.permissions).toEqual(defaultPermissionsForRole('receptionist'))
    })
  })

  test.describe('Cenário 4 — hierarquia do /team', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 3 } })

    test('Convidar no topo (não afunda) + convite pendente na tabela; modal mostra descrição do papel', async ({
      org,
      authedPage,
    }) => {
      const pendingWhatsapp = uniqueWhatsapp()
      const pendingDisplay = formatBrazilPhone(pendingWhatsapp)
      await seedInvite({
        orgId: org.orgId,
        mobile: pendingWhatsapp,
        role: 'receptionist',
        invitedBy: org.uid,
      })

      await authedPage.goto('/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()

      const convidar = authedPage.getByRole('button', { name: 'Convidar', exact: true })
      const firstMember = teamRow(authedPage, 'Profissional 1')
      await expect(convidar).toBeVisible()
      await expect(firstMember).toBeVisible()
      const convidarBox = await convidar.boundingBox()
      const memberBox = await firstMember.boundingBox()
      expect(convidarBox).not.toBeNull()
      expect(memberBox).not.toBeNull()
      expect(convidarBox!.y).toBeLessThan(memberBox!.y)

      await expect(authedPage.getByText(pendingDisplay)).toBeVisible()
      await expect(firstMember).toBeVisible()

      await convidar.click()
      const dialog = authedPage.getByRole('dialog', { name: 'Convidar membro' })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('radio', { name: /^Profissional/ })).toBeVisible()
      await expect(dialog.getByText(roleDescription('member_operator'))).toBeVisible()
    })
  })

  test.describe('Baseline — render + empty + owner não-editável', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

    test('/team abre só com owner; owner sem ações e seu detalhe redireciona', async ({
      org,
      authedPage,
    }) => {
      await authedPage.goto('/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()
      await expect(authedPage.getByRole('button', { name: 'Convidar', exact: true })).toBeVisible()

      const ownerRow = teamRow(authedPage, '(você)')
      await expect(ownerRow).toBeVisible()
      await expect(ownerRow.getByRole('button', { name: /^Editar/ })).toHaveCount(0)

      const pros = new MemberOperationsPage(authedPage)
      await pros.gotoByUserId(org.uid)
      await expect(authedPage).toHaveURL(/#settings\/team$/)
    })
  })
})
