import type { Locator, Page } from '@playwright/test'

export const teamRow = (page: Page, text: string): Locator =>
  page.getByRole('list', { name: 'Membros' }).getByRole('listitem').filter({ hasText: text })

export async function openMember(page: Page, name: string): Promise<void> {
  await teamRow(page, name).getByRole('link', { name }).click()
}
