import { expect, test } from '../fixtures'
import { nextWeekday } from '../helpers/date'
import { patchUser, seedService, uniqueWhatsapp } from '../helpers/session'
import { MemberOperationsPage, PublicBookingPage, orgSlug } from '../pages'

function memberOperatorUserId(memberOperationId: string): string {
  return `e2e-prof-user-${memberOperationId}`
}

async function patchUserMobile(uid: string, mobile: string | null): Promise<void> {
  await patchUser(uid, { mobile, completion_completed: mobile !== null }, new Date().toISOString())
}

test.describe(
  'Professionals — status operacional derivado na leitura (#1047)',
  { tag: '@critical' },
  () => {
    test.use({
      orgInput: {
        unitCount: 1,
        memberOperationCount: 1,
        memberOperationOperationalStatus: 'incomplete',
      },
    })

    test('não há input de status — o status é texto read-only derivado', async ({ authedPage }) => {
      const pros = new MemberOperationsPage(authedPage)
      await pros.gotoList()
      await expect(pros.incompleteBadge('Profissional 1')).toBeVisible()

      await pros.openMember('Profissional 1')
      await expect(pros.dialog().locator('[name="operationalStatus"]')).toHaveCount(0)
    })

    test('sem WhatsApp/serviço fica incompleto e não aparece na agenda pública', async ({
      org,
      authedPage,
      page,
    }) => {
      const proId = org.memberOperationIds[0]!
      const unitId = org.unitIds[0]!

      await patchUserMobile(memberOperatorUserId(proId), null)

      const serviceId = await seedService(org.orgId, {
        name: 'Corte',
        durationMinutes: 30,
        priceCents: 5000,
        publicVisible: true,
        unitIds: [unitId],
      })

      const pros = new MemberOperationsPage(authedPage)
      await pros.gotoList()
      await expect(pros.incompleteBadge('Profissional 1')).toBeVisible()

      const booking = new PublicBookingPage(page, orgSlug(org.orgId))
      await booking.gotoAvailability('unidade-1', { serviceId, from: nextWeekday('Wed') })
      await expect(booking.slotByMemberOperation('Profissional 1')).toHaveCount(0)
    })

    test('completar o perfil (unidade + serviço + WhatsApp) vira operacional sozinho', async ({
      org,
      authedPage,
      page,
    }) => {
      const proId = org.memberOperationIds[0]!
      const unitId = org.unitIds[0]!

      await patchUser(
        memberOperatorUserId(proId),
        { mobile: uniqueWhatsapp() },
        new Date().toISOString(),
      )

      const serviceId = await seedService(org.orgId, {
        name: 'Corte',
        durationMinutes: 30,
        priceCents: 5000,
        publicVisible: true,
        unitIds: [unitId],
      })

      const pros = new MemberOperationsPage(authedPage)
      await pros.gotoList()
      await expect(pros.incompleteBadge('Profissional 1')).toBeVisible()

      await pros.openMember('Profissional 1')
      await pros.toggleOptions('Serviços', ['Corte'])
      await pros.saveButton().click()
      await expect(authedPage.getByText('Membro atualizado')).toBeVisible()

      await pros.gotoList()
      await expect(pros.actionsButton('Profissional 1')).toBeVisible()
      await expect(pros.incompleteBadge('Profissional 1')).toHaveCount(0)

      const booking = new PublicBookingPage(page, orgSlug(org.orgId))
      await booking.gotoAvailability('unidade-1', { serviceId, from: nextWeekday('Wed') })
      await expect(booking.slotByMemberOperation('Profissional 1').first()).toBeVisible()
    })
  },
)
