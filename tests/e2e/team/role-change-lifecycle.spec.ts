import {
  AccessKind,
  defaultPermissionsForRole,
  membershipDocId,
  MembershipPermissions,
} from '@/domain'
import type { z } from 'zod'
import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import {
  readMemberOperationByUserId,
  readRow,
  seedAuthUser,
  seedMembershipFor,
  seedService,
} from '../helpers/session'
import { MemberOperationsPage } from '../pages'

async function readMembershipRow(
  orgId: string,
  membershipId: string,
): Promise<{ accessKind: z.infer<typeof AccessKind>; permissions: MembershipPermissions } | null> {
  const row = await readRow('memberships', rowRef(orgId, membershipId))
  if (!row) return null
  return {
    accessKind: AccessKind.parse(row.access_kind),
    permissions: MembershipPermissions.parse(row.permissions),
  }
}

test.describe('Equipe — role-edit com lifecycle (#1086)', { tag: '@critical' }, () => {
  test.describe('receptionist → memberOperation materializa a projeção', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

    test('troca de papel materializa a projeção (não-operável até o perfil completar)', async ({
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

      await pros.openMember('E2E Invitee')
      await expect(pros.roleRadio('Profissional')).toBeChecked()
      await authedPage.keyboard.press('Escape')

      const membership = await readMembershipRow(org.orgId, membershipDocId(org.orgId, member.uid))
      expect(membership?.accessKind).toBe('member_operator')
      expect(membership?.permissions).toEqual(defaultPermissionsForRole('member_operator'))

      const svc = await seedService(org.orgId, {
        name: 'Corte Operável',
        publicVisible: true,
        unitId: org.unitIds[0],
      })
      await pros.openMember('E2E Invitee')
      await pros.toggleOptions('Serviços', ['Corte Operável'])
      await pros.saveButton().click()
      await expect(authedPage.getByText('Membro atualizado').first()).toBeVisible()

      await expect
        .poll(
          async () => (await readMemberOperationByUserId(org.orgId, member.uid))?.operationalStatus,
        )
        .toBe('operational')
      expect(svc).toBeTruthy()
    })
  })

  test.describe('memberOperation → receptionist desativa a projeção', () => {
    test.use({
      orgInput: {
        unitCount: 1,
        memberOperationCount: 1,
        memberOperationOperationalStatus: 'operational',
      },
    })

    test('demoção desativa a projeção (sai da agenda) sem deletar; permissões re-derivam', async ({
      org,
      authedPage,
    }) => {
      const proUid = `e2e-prof-user-${org.memberOperationIds[0]!}`

      const before = await readMemberOperationByUserId(org.orgId, proUid)
      expect(before?.operationalStatus).toBe('operational')

      const pros = new MemberOperationsPage(authedPage)
      await pros.openMember('Profissional 1')
      await expect(pros.roleRadio('Profissional')).toBeChecked()

      await pros.roleRadio('Recepção').click()
      await pros.saveButton().click()
      await expect
        .poll(
          async () =>
            (await readMembershipRow(org.orgId, membershipDocId(org.orgId, proUid)))?.accessKind,
        )
        .toBe('receptionist')
      const after = await readMemberOperationByUserId(org.orgId, proUid)
      expect(after).not.toBeNull()

      const membership = await readMembershipRow(org.orgId, membershipDocId(org.orgId, proUid))
      expect(membership?.accessKind).toBe('receptionist')
      expect(membership?.permissions).toEqual(defaultPermissionsForRole('receptionist'))
    })
  })
})
