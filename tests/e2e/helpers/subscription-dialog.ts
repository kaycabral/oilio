import { expect, type Page } from '@playwright/test'
import { chooseOptionByIndex } from './select'

export async function createSubscriptionViaDialog(
  page: Page,
  options: { plan?: RegExp } = {},
): Promise<void> {
  await page.goto('/subscriptions?new=1')
  const dialog = page.getByRole('dialog', { name: 'Nova assinatura' })
  await expect(dialog).toBeVisible()
  await chooseOptionByIndex(dialog, 'Cliente', 0)
  if (options.plan) await dialog.getByRole('radio', { name: options.plan }).click()
  await dialog.getByRole('button', { name: 'Criar assinatura' }).click()
  await page.getByRole('button', { name: 'Abrir', exact: true }).click()
  await expect(page).toHaveURL(/\/subscriptions\/[^?]+$/)
}
