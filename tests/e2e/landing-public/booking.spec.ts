import type { OrgBranding, StoredOrg } from '@/domain/types/org'
import { orgToRow, storedOrgFromRow } from '@/shared/db/mappers/org'
import { must } from '@/shared/db/query'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { nextWeekday } from '../helpers/date'
import { expectHttpNotFound } from '../helpers/not-found'
import { linkMemberOperationToServices, seedService } from '../helpers/session'
import { orgSlug, PublicBookingPage } from '../pages'

async function patchOrgBranding(
  orgId: string,
  branding: { logoUrl?: string; bannerUrl?: string; description?: string },
): Promise<void> {
  const db = adminDb()
  const row = must(await db.from('orgs').select('*').eq('org_id', orgId).maybeSingle())
  if (!row) throw new Error(`patchOrgBranding: org ${orgId} not found`)
  const current = storedOrgFromRow(row)
  const nextBranding: OrgBranding = {
    logoUrl: branding.logoUrl ?? current.branding.logoUrl,
    bannerUrl: branding.bannerUrl ?? current.branding.bannerUrl,
    description: branding.description ?? current.branding.description,
  }
  const next: StoredOrg = {
    ...current,
    branding: nextBranding,
    updatedAt: new Date().toISOString(),
  }
  must(await db.from('orgs').update(orgToRow(next)).eq('org_id', orgId))
}

test.describe('Landing pública — branding + catálogo + agendamento', () => {
  test.describe('empresa com unidade + profissional', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 1 } })

    test(
      'renderiza branding + catálogo público e completa booking',
      { tag: '@critical' },
      async ({ org, authedPage: page }) => {
        const slug = orgSlug(org.orgId)

        await patchOrgBranding(org.orgId, {
          logoUrl: 'https://example.com/logo.png',
          bannerUrl: 'https://example.com/banner.png',
          description: 'Test studio descrição pública.',
        })

        const serviceId = await seedService(org.orgId, {
          name: 'Corte Premium',
          durationMinutes: 30,
          priceCents: 6500,
          publicVisible: true,
          unitIds: org.unitIds,
        })
        await seedService(org.orgId, {
          name: 'Serviço Interno',
          durationMinutes: 30,
          priceCents: 4500,
          publicVisible: false,
          unitIds: org.unitIds,
        })
        await linkMemberOperationToServices(org.orgId, org.memberOperationIds[0]!, [serviceId])

        const booking = new PublicBookingPage(page, slug)

        await booking.gotoCatalog()
        await expect(booking.orgHeading()).toBeVisible()
        await expect(page.getByText('Test studio descrição pública.')).toBeVisible()
        await expect(booking.serviceCard('Corte Premium')).toBeVisible()
        await expect(page.getByText(/R\$\s*65,00/)).toBeVisible()
        await expect(page.getByText('Serviço Interno')).toHaveCount(0)

        await booking.gotoAvailability('unidade-1', { serviceId, from: nextWeekday('Wed') })
        await booking
          .slotByMemberOperation(/profissional 1/i)
          .first()
          .click()
        await booking.confirmButton().click()
        await expect(booking.successHeading()).toBeVisible()
      },
    )
  })

  test('slug inexistente retorna 404', async ({ page }) => {
    await expectHttpNotFound(page, '/nao-existe-este-org-xyz-123')
  })
})
