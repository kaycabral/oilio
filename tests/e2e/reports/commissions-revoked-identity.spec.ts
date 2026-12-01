import { anonymizedLabel, buildUserAnonymizationScrub, membershipDocId } from '@/domain'
import { expect, test } from '../fixtures'
import { updateRows } from '../helpers/admin-db'
import { filterOptions } from '../helpers/select'
import { patchUser, seedClosedOrder, seedCommission, type SeededOrg } from '../helpers/session'

async function revokeMembership(orgId: string, userId: string): Promise<void> {
  const membershipId = membershipDocId(orgId, userId)
  const changed = await updateRows(
    'memberships',
    { org_id: orgId, id: membershipId },
    { status: 'revoked', updated_at: new Date().toISOString() },
  )
  if (changed === 0) throw new Error(`revokeMembership: membership ${membershipId} not found`)
}

async function anonymizeUser(uid: string): Promise<void> {
  const now = new Date().toISOString()
  const scrub = buildUserAnonymizationScrub(now)
  const patched = await patchUser(
    uid,
    {
      display_name: scrub.displayName,
      mobile: scrub.mobile,
      email: scrub.email,
      birth_date: scrub.birthDate,
      tax_identity: scrub.taxIdentity,
      bio: scrub.bio,
      specialties: scrub.specialties,
      avatar_url: scrub.avatarUrl,
      anonymized_at: scrub.anonymizedAt,
    },
    now,
  )
  if (!patched) throw new Error(`anonymizeUser: user ${uid} not found`)
}

async function seedCommissionWithSnapshot(
  org: SeededOrg,
  c: {
    attributedUserId: string
    attributedMemberName: string
    itemName: string
    createdAt: string
  },
): Promise<void> {
  const orderId = await seedClosedOrder({
    orgId: org.orgId,
    unitId: org.unitIds[0] ?? 'unit',
    customerId: null,
    attributedUserId: c.attributedUserId,
    totalCents: 5000,
    closedAt: c.createdAt,
  })
  await seedCommission({
    orgId: org.orgId,
    attributedUserId: c.attributedUserId,
    amountCents: 2500,
    liquidationStatus: 'pendente',
    orderId,
    itemName: c.itemName,
    attributedMemberName: c.attributedMemberName,
  })
}

test.describe(
  'Comissão de profissional revogado fica identificável (#1106)',
  { tag: '@critical' },
  () => {
    test.use({
      orgInput: { memberOperationCount: 1, memberOperationOperationalStatus: 'operational' },
    })

    test('AC-11/AC-03: revogar a membership não some o nome — snapshot mostra o nome real', async ({
      org,
      authedPage,
    }) => {
      const proId = org.memberOperationIds[0]!
      const proUser = `e2e-prof-user-${proId}`
      const realName = 'Profissional 1'
      const now = new Date().toISOString()

      await seedCommissionWithSnapshot(org, {
        attributedUserId: proUser,
        attributedMemberName: realName,
        itemName: 'Corte do Revogado',
        createdAt: now,
      })

      await revokeMembership(org.orgId, proUser)

      await authedPage.goto('/reports')
      await expect(
        authedPage.getByRole('heading', { name: 'Relatório de comissões' }),
      ).toBeVisible()

      await expect(authedPage.getByText('Corte do Revogado')).toBeVisible()

      await expect(authedPage.getByText(realName).first()).toBeVisible()

      const commissionsRegion = authedPage.locator('form', {
        has: authedPage.getByRole('button', { name: 'Filtrar' }),
      })
      await expect(commissionsRegion).toBeVisible()
      const revokedRow = authedPage.getByRole('listitem').filter({ hasText: 'Corte do Revogado' })
      await expect(revokedRow.getByText(realName)).toBeVisible()
    })

    test('AC-11 (b): anonimizar a conta GLOBAL do profissional não some o nome — snapshot vence o join ao vivo', async ({
      org,
      authedPage,
    }) => {
      const proId = org.memberOperationIds[0]!
      const proUser = `e2e-prof-user-${proId}`
      const realName = 'Profissional 1'
      const now = new Date().toISOString()

      await seedCommissionWithSnapshot(org, {
        attributedUserId: proUser,
        attributedMemberName: realName,
        itemName: 'Corte do Anonimizado',
        createdAt: now,
      })

      await anonymizeUser(proUser)

      const neutralLabel = anonymizedLabel(proUser, 'Profissional')

      await authedPage.goto('/reports')
      await expect(
        authedPage.getByRole('heading', { name: 'Relatório de comissões' }),
      ).toBeVisible()

      await expect(authedPage.getByText('Corte do Anonimizado')).toBeVisible()

      const anonRow = authedPage.getByRole('listitem').filter({ hasText: 'Corte do Anonimizado' })
      await expect(anonRow.getByText(realName)).toBeVisible()
      await expect(anonRow.getByText(neutralLabel)).toHaveCount(0)

      const memberOptions = await filterOptions(authedPage, 'Membro')
      await expect(memberOptions.filter({ hasText: neutralLabel })).toBeAttached()
      await authedPage.keyboard.press('Escape')
    })
  },
)
