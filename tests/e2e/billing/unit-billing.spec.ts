import { must } from '@/shared/db/query'
import type { BrowserContext } from '@playwright/test'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'

const DAY_MS = 24 * 60 * 60 * 1000

async function setActiveUnitCookie(
  context: BrowserContext,
  baseURL: string | undefined,
  unitId: string,
): Promise<void> {
  const url = new URL(baseURL ?? 'http://localhost:3005')
  await context.addCookies([
    {
      name: 'activeUnitId',
      value: unitId,
      domain: url.hostname,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
}

async function markUnpaid(orgId: string, unitId: string, daysAgo: number): Promise<void> {
  must(
    await adminDb()
      .from('unit_billing')
      .update({
        status: 'incomplete',
        stripe_subscription_id: null,
        payment_due_since: new Date(Date.now() - daysAgo * DAY_MS).toISOString(),
      })
      .eq('org_id', orgId)
      .eq('unit_id', unitId),
  )
}

test.describe('Cobrança por unidade (#240)', { tag: '@critical' }, () => {
  test.use({ orgInput: { unitCount: 2, tier: 'pro' } })

  test('o aviso de pagamento aparece só na unidade pendente', async ({
    authedPage,
    context,
    org,
    baseURL,
  }) => {
    const [paid, unpaid] = org.unitIds
    expect(paid).toBeTruthy()
    expect(unpaid).toBeTruthy()
    await markUnpaid(org.orgId, String(unpaid), 2)

    await setActiveUnitCookie(context, baseURL, String(paid))
    await authedPage.goto('/agenda')
    await expect(authedPage.getByRole('heading', { name: 'Agenda' })).toBeVisible()
    await expect(authedPage.getByRole('region', { name: 'Aviso' })).toHaveCount(0)

    await setActiveUnitCookie(context, baseURL, String(unpaid))
    await authedPage.goto('/agenda')
    await expect(
      authedPage
        .getByRole('region', { name: 'Aviso' })
        .getByText('Pagamento do plano Pro pendente.'),
    ).toBeVisible()
  })

  test('a unidade sem pagamento depois da carência perde o Pro só nela', async ({
    authedPage,
    context,
    org,
    baseURL,
  }) => {
    const [paid, unpaid] = org.unitIds
    await markUnpaid(org.orgId, String(unpaid), 15)

    await setActiveUnitCookie(context, baseURL, String(unpaid))
    await authedPage.goto('/agenda')
    await expect(
      authedPage.getByRole('region', { name: 'Aviso' }).getByText('Recursos do Pro pausados.'),
    ).toBeVisible()
    await authedPage.goto('/reports')
    await expect(authedPage.getByText('Relatórios são um recurso do Pro')).toBeVisible()

    await setActiveUnitCookie(context, baseURL, String(paid))
    await authedPage.goto('/agenda')
    await expect(authedPage.getByRole('link', { name: 'Relatórios' }).first()).toBeVisible()
  })
})
