import { expect, test } from './fixtures'

test.describe('Login com sessão ativa', () => {
  test('voltar pro /login já logado leva direto pro app, sem pedir código', async ({
    authedPage: page,
  }) => {
    await page.goto('/login')
    await expect(page).not.toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toHaveCount(0)
  })

  test('respeita o next seguro', async ({ authedPage: page }) => {
    await page.goto('/login?next=/agenda')
    await expect(page).toHaveURL(/\/agenda/)
    await expect(page.locator('html[data-hydrated="true"]')).toBeAttached()
  })

  test('ignora next externo', async ({ authedPage: page }) => {
    await page.goto('/login?next=https://evil.example')
    await expect(page.locator('html[data-hydrated="true"]')).toBeAttached()
    await expect(page).toHaveURL((url) => url.origin !== 'https://evil.example')
    await expect(page).not.toHaveURL(/\/login/)
  })
})
