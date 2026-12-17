import { expect, test } from '../fixtures'
import { expectHttpNotFound } from '../helpers/not-found'
import { orgSlug, UnitsPage } from '../pages'

test.describe(
  'Publish self-booking — not bookable without the minimum (#988)',
  { tag: '@critical' },
  () => {
    test.use({
      orgInput: {
        hasBusinessHours: false,
        memberOperationCount: 0,
      },
    })

    test('AC-06: the per-unit readiness card lists the missing items', async ({ authedPage }) => {
      const units = new UnitsPage(authedPage)
      await units.gotoActive()
      await expect(units.bookingGroup().getByText('Fora do ar', { exact: true })).toBeVisible()

      const checklist = units.bookingGroup()
      await expect(
        checklist.getByText('Endereço e horário de funcionamento preenchidos'),
      ).toBeVisible()
      await expect(checklist.getByText('1 serviço público oferecido nesta unidade')).toBeVisible()
      await expect(checklist.getByText('1 profissional aprovado nesta unidade')).toBeVisible()
    })

    test('AC-08 (negative): the public page does not resolve while the unit is not bookable', async ({
      org,
      page,
    }) => {
      const slug = orgSlug(org.orgId)

      await expectHttpNotFound(page, `/${slug}`)
      await expectHttpNotFound(page, `/${slug}/unidade-1`)
    })
  },
)
