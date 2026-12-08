import { expect, test } from '../fixtures'
import { expectFilterValue } from '../helpers/select'
import { seedCustomer, seedSubscriptionPlan } from '../helpers/session'
import { createSubscriptionViaDialog } from '../helpers/subscription-dialog'

test.describe('List-surface pattern — three states (#1072)', () => {
  test('no data → EmptyState protagonist, header CTA + filter tabs hidden', async ({
    authedPage,
  }) => {
    await authedPage.goto('/subscriptions')

    await expect(authedPage.getByText('Nenhuma assinatura cadastrada')).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Nova assinatura' })).toBeVisible()

    await expect(authedPage.getByRole('heading', { name: 'Assinaturas' })).toBeHidden()
    await expect(authedPage.getByRole('button', { name: /^Filtros/ })).toBeHidden()
  })

  test('with data → normal chrome; filtered-empty → filters stay + no-results', async ({
    org,
    authedPage,
  }) => {
    const ts = Date.now().toString()
    const planLabel = `Plano LS ${ts}`
    await seedSubscriptionPlan(org.orgId, { name: planLabel })
    await seedCustomer(org.orgId)

    await createSubscriptionViaDialog(authedPage)
    await expect(authedPage.getByText('Ativa', { exact: true }).first()).toBeVisible()

    await authedPage.goto('/subscriptions?status=open')
    await expect(authedPage.getByRole('heading', { name: 'Assinaturas' })).toBeVisible()
    await expectFilterValue(authedPage, 'Status', 'Em aberto')
    await expect(authedPage.getByText(planLabel)).toBeVisible()

    await authedPage.goto('/subscriptions?status=cancelled')
    await expect(authedPage.getByRole('heading', { name: 'Assinaturas' })).toBeVisible()
    await expectFilterValue(authedPage, 'Status', 'Encerradas')
    await expect(
      authedPage.getByText(/nenhuma assinatura corresponde a esses filtros/i),
    ).toBeVisible()
    await expect(authedPage.getByText('Nenhuma assinatura cadastrada')).toBeHidden()
  })
})
