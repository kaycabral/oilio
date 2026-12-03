import { membershipDocId } from '@/domain'
import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { readRow, seedAuthUser, seedMembershipFor } from '../helpers/session'
import { MemberOperationsPage } from '../pages'

async function readMembershipStatus(orgId: string, membershipId: string): Promise<string | null> {
  const row = await readRow('memberships', rowRef(orgId, membershipId))
  return typeof row?.status === 'string' ? row.status : null
}

test.describe('Equipe — suspender/reativar membro (#1053)', { tag: '@critical' }, () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('diálogo mostra a ação; suspender suspende; reativar volta', async ({ org, authedPage }) => {
    const member = await seedAuthUser()
    await seedMembershipFor(org.orgId, member.uid, { role: 'receptionist' })
    const membershipId = membershipDocId(org.orgId, member.uid)

    expect(await readMembershipStatus(org.orgId, membershipId)).toBe('active')

    const pros = new MemberOperationsPage(authedPage)
    await pros.gotoList()
    await expect(pros.memberRow('E2E Invitee')).toContainText('Ativo')

    const dialog = await pros.openMember('E2E Invitee')
    await dialog.getByRole('button', { name: 'Suspender acesso', exact: true }).click()
    await pros.confirm('Suspender')
    await expect(authedPage.getByText('Acesso suspenso')).toBeVisible()
    await expect.poll(() => readMembershipStatus(org.orgId, membershipId)).toBe('suspended')

    await pros.gotoList()
    await expect(pros.memberRow('E2E Invitee')).toContainText('Suspenso')

    const reopened = await pros.openMember('E2E Invitee')
    await reopened.getByRole('button', { name: 'Reativar acesso', exact: true }).click()
    await pros.confirm('Reativar')
    await expect(authedPage.getByText('Acesso reativado')).toBeVisible()
    await expect.poll(() => readMembershipStatus(org.orgId, membershipId)).toBe('active')
  })

  test('owner não tem ação de suspensão (identidade imutável)', async ({ authedPage }) => {
    const pros = new MemberOperationsPage(authedPage)
    await pros.gotoList()
    await expect(pros.memberRow('(você)')).toBeVisible()
    await expect(pros.memberRow('(você)').getByRole('button')).toHaveCount(0)
    await expect(authedPage.getByRole('button', { name: 'Suspender acesso' })).toHaveCount(0)
  })
})
