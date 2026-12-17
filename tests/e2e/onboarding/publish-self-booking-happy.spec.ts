import { expect, test } from '../fixtures'
import { checkStable, fillStable } from '../helpers/hydration'
import { stubPaulistaPostalCode } from '../helpers/lookup'
import { expectHttpNotFound } from '../helpers/not-found'
import { linkMemberOperationToServices, seedService } from '../helpers/session'
import { PublicBookingPage, UnitsPage, orgSlug } from '../pages'

test.describe('Publish self-booking — happy path (#988)', { tag: '@critical' }, () => {
  test.use({
    orgInput: {
      hasBusinessHours: false,
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
    },
  })

  test('AC-07/AC-08: filling the unit hours makes it bookable → public page live', async ({
    org,
    authedPage,
    page,
  }) => {
    const slug = orgSlug(org.orgId)
    const unitId = org.unitIds[0]!

    const serviceId = await seedService(org.orgId, {
      name: 'Corte Publicado',
      priceCents: 5000,
      publicVisible: true,
      unitId: unitId,
    })
    await linkMemberOperationToServices(org.orgId, org.memberOperationIds[0]!, [serviceId])

    await expectHttpNotFound(page, `/${slug}/unidade-1`)

    await stubPaulistaPostalCode(authedPage)

    const units = new UnitsPage(authedPage)
    await units.gotoActive()
    await expect(units.bookingGroup().getByText('Fora do ar', { exact: true })).toBeVisible()

    await units.openEdit()
    await fillStable(authedPage.locator('input[name="postalCode"]'), '01310100')
    await fillStable(authedPage.locator('input[name="number"]'), '123')

    await checkStable(authedPage.getByRole('switch', { name: 'Segunda', exact: true }))
    await new UnitsPage(authedPage).saveEdit()

    await units.gotoActive()
    await expect(units.bookingGroup().getByText('No ar', { exact: true })).toBeVisible()

    const booking = new PublicBookingPage(page, slug)
    const after = await page.goto(`/${slug}/unidade-1`)
    expect(after?.status()).toBe(200)
    await expect(booking.serviceCard('Corte Publicado')).toBeVisible()
  })
})
