import { expect, type Locator, type Page } from '@playwright/test'

export async function openNewPlanDialog(page: Page): Promise<Locator> {
  await page.goto('/plans')
  await page.getByRole('button', { name: 'Novo plano' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Novo plano' })
  await expect(dialog).toBeVisible()
  return dialog
}
