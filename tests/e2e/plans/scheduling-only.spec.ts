import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { selectRows, updateRows } from '../helpers/admin-db'
import { expectNotFound } from '../helpers/not-found'
import { seedCustomer, seedSubscription, seedSubscriptionPlan } from '../helpers/session'

const sidebar = (page: Page) => page.locator('[data-sidebar="content"]')

test.describe('Planos e assinaturas só com agendamento (#555)', () => {
  test.use({ orgInput: { unitCount: 1, tier: 'pro' } })

  test('comércio não vê planos nem assinaturas e os dados continuam', async ({
    org,
    authedPage,
  }) => {
    const planId = await seedSubscriptionPlan(org.orgId, { name: 'Plano Legado Varejo' })
    const customerId = await seedCustomer(org.orgId)
    const subscriptionId = await seedSubscription(org.orgId, customerId, { status: 'active' })
    await updateRows(
      'units',
      { org_id: org.orgId },
      { agenda_mode: 'always_open', agenda: { mode: 'always_open' } },
    )

    await authedPage.goto('/dashboard')
    await expect(authedPage.getByText('Faturamento', { exact: true })).toBeVisible()
    await expect(authedPage.getByText('MRR', { exact: true })).toHaveCount(0)
    await expect(authedPage.getByText('Assinantes ativos')).toHaveCount(0)

    const nav = sidebar(authedPage)
    await expect(nav.getByRole('link', { name: 'Vendas' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Agenda' })).toHaveCount(0)
    await expect(nav.getByRole('link', { name: 'Assinaturas' })).toHaveCount(0)
    await expect(nav.getByRole('link', { name: 'Planos' })).toHaveCount(0)

    await expectNotFound(authedPage, '/plans')
    await expectNotFound(authedPage, `/plans/${planId}`)
    await expectNotFound(authedPage, '/subscriptions')
    await expectNotFound(authedPage, `/subscriptions/${subscriptionId}`)

    expect(await selectRows('subscription_plans', { id: planId })).toHaveLength(1)
    expect(await selectRows('subscriptions', { id: subscriptionId })).toHaveLength(1)
  })

  test('barbearia segue com planos e assinaturas', async ({ authedPage }) => {
    await authedPage.goto('/dashboard')
    await expect(authedPage.getByText('MRR', { exact: true })).toBeVisible()

    const nav = sidebar(authedPage)
    await expect(nav.getByRole('link', { name: 'Assinaturas' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Planos' })).toBeVisible()

    await authedPage.goto('/plans')
    await expect(authedPage.getByText('Nenhum plano cadastrado')).toBeVisible()
    await authedPage.goto('/subscriptions')
    await expect(authedPage).toHaveURL(/\/subscriptions/)
    await expect(authedPage.getByRole('heading', { name: 'Página não encontrada' })).toHaveCount(0)
  })
})
