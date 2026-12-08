import { expect, test } from '../fixtures'
import { chooseOptionByIndex, expectFilterValue } from '../helpers/select'
import { seedCustomer, seedSubscriptionPlan } from '../helpers/session'

test.describe('Empty-state protagonista — Feature DoD (brief 0034 · #1071)', () => {
  test('Cenário 1 — lista sem dados é protagonista (esconde header + filtros)', async ({
    authedPage,
  }) => {
    await authedPage.goto('/subscriptions')

    await expect(authedPage.getByText('Nenhuma assinatura cadastrada')).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Nova assinatura' })).toBeVisible()
    await expect(authedPage.getByRole('heading', { name: 'Assinaturas' })).toBeHidden()
    await expect(authedPage.getByRole('button', { name: /^Filtros/ })).toBeHidden()
    await expect(authedPage.getByRole('searchbox')).toBeHidden()

    await authedPage.goto('/customers')
    await expect(authedPage.getByText('Nenhum cliente cadastrado')).toBeVisible()
    await expect(authedPage.getByRole('heading', { name: 'Clientes' })).toBeHidden()
  })

  test('Cenário 4 — sem superfície interativa prematura no vazio (1 CTA só)', async ({
    authedPage,
  }) => {
    await authedPage.goto('/subscriptions')
    await expect(authedPage.getByText('Nenhuma assinatura cadastrada')).toBeVisible()

    const surface = authedPage.locator('[data-slot="empty-state"]')
    await expect(surface).toBeVisible()
    await expect(surface.getByRole('button')).toHaveCount(1)
    await expect(surface.getByRole('link')).toHaveCount(0)
  })

  test('Cenários 2 + 3 + Baseline — fluxo real: vazio → criar → chrome normal → filtrado-vazio', async ({
    org,
    authedPage,
  }) => {
    const ts = Date.now().toString()
    const planLabel = `Plano DoD ${ts}`
    await seedSubscriptionPlan(org.orgId, { name: planLabel })
    await seedCustomer(org.orgId)

    await authedPage.goto('/subscriptions')
    await expect(authedPage.getByText('Nenhuma assinatura cadastrada')).toBeVisible()

    await authedPage.getByRole('button', { name: 'Nova assinatura' }).click()
    const dialog = authedPage.getByRole('dialog', { name: 'Nova assinatura' })
    await chooseOptionByIndex(dialog, 'Cliente', 0)
    await dialog.getByRole('button', { name: 'Criar assinatura' }).click()
    await authedPage.getByRole('button', { name: 'Abrir', exact: true }).click()
    await expect(authedPage).toHaveURL(/\/subscriptions\/[^?]+$/)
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
