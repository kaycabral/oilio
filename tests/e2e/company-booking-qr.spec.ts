import { expect, test } from './fixtures'
import { setActiveUnitCookie } from './helpers/session'
import { orgSlug, UnitsPage } from './pages'

test.describe('Unidade — QR por unidade', () => {
  test.use({ orgInput: { unitCount: 2, memberOperationCount: 1 } })

  test('QR por unidade aponta pra /{slug}/{unitSlug} nas configurações da unidade', async ({
    context,
    org,
    authedPage,
    baseURL,
  }) => {
    const slug = orgSlug(org.orgId)

    for (const [i, unitId] of org.unitIds.entries()) {
      const unitSlug = `unidade-${i + 1}`
      await setActiveUnitCookie(context, unitId, baseURL ?? undefined)
      await new UnitsPage(authedPage).gotoActive(`Unidade ${i + 1}`)

      await expect(authedPage.getByText('QR pra agendamento')).toBeVisible()
      await expect(authedPage.getByText(new RegExp(`/signup\\?.*from=${slug}`))).toBeVisible()
      await expect(authedPage.getByText(`/${unitSlug}`, { exact: true })).toBeVisible()
    }
  })
})
