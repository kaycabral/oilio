import { expect, test } from '../fixtures'

const FREE_QUOTA_NAV_LABELS = ['Planos', 'Assinaturas'] as const

test.describe('Billing — tier gating (brief 0088)', { tag: '@critical' }, () => {
  test.describe('Free Negócio — off-plan surfaces locked', () => {
    test.use({ orgInput: { tier: 'free' } })

    test('/reports mostra o cadeado e o caminho para o Pro', async ({ authedPage }) => {
      const res = await authedPage.goto('/reports')
      expect(res?.status()).toBe(200)
      await expect(authedPage.getByText('Relatórios são um recurso do Pro')).toBeVisible()
      await expect(authedPage.getByRole('button', { name: 'Fazer upgrade' }).first()).toBeVisible()
    })

    test('a nav mostra as superfícies fora do plano com cadeado', async ({ authedPage }) => {
      await authedPage.goto('/agenda')
      await expect(authedPage.getByRole('link', { name: 'Relatórios' }).first()).toBeVisible()
      await expect(authedPage.getByRole('link', { name: 'Vendas' })).toBeVisible()
      await expect(authedPage.getByRole('link', { name: 'Clientes' })).toBeVisible()
    })

    test('planos e assinaturas ficam abertos no Grátis, dentro da cota', async ({ authedPage }) => {
      await authedPage.goto('/agenda')
      for (const label of FREE_QUOTA_NAV_LABELS) {
        await expect(authedPage.getByRole('link', { name: label }).first()).toBeVisible()
      }
      const plansRes = await authedPage.goto('/plans')
      expect(plansRes?.status()).toBe(200)
    })

    test('billing surface segue acessível (não é gated) e oferece o upgrade', async ({
      authedPage,
    }) => {
      await authedPage.goto('/orders#settings/billing')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Cobrança' }),
      ).toBeVisible()
      await expect(authedPage.getByText('Plano Grátis')).toBeVisible()
      await expect(authedPage.getByRole('button', { name: /Assinar o Pro/ })).toBeVisible()
    })
  })

  test.describe('Pro Negócio — tudo funciona, sem regressão (C1)', () => {
    test.use({ orgInput: { tier: 'pro' } })

    test('nav mostra as superfícies e as rotas abrem', async ({ authedPage }) => {
      await authedPage.goto('/agenda')
      for (const label of ['Relatórios', 'Copiloto']) {
        await expect(authedPage.getByRole('link', { name: label })).toBeVisible()
      }

      const plansRes = await authedPage.goto('/plans')
      expect(plansRes?.status()).toBe(200)
      await expect(authedPage.getByRole('button', { name: /Novo plano/ })).toBeVisible()
      await expect(authedPage.getByRole('button', { name: /Fazer upgrade/ })).toHaveCount(0)

      await authedPage.goto('/reports')
      await expect(authedPage.getByRole('button', { name: /Exportar CSV/ })).toBeVisible()
    })

    test('billing surface mostra o plano Pro ativo', async ({ authedPage }) => {
      await authedPage.goto('/orders#settings/billing')
      await expect(authedPage.getByText('Plano Pro')).toBeVisible()
      await expect(authedPage.getByRole('button', { name: /Ajustar plano/ })).toBeVisible()
      await expect(authedPage.getByRole('button', { name: /Assinar o Pro/ })).toBeHidden()
    })
  })
})
