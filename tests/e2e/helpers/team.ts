import type { Locator, Page } from '@playwright/test'

export const teamRow = (page: Page, text: string): Locator =>
  page.getByRole('list', { name: 'Membros' }).getByRole('listitem').filter({ hasText: text })

export async function openMember(page: Page, name: string): Promise<void> {
  await teamRow(page, name)
    .getByRole('button', { name: `Ações de ${name}`, exact: true })
    .click()
  await page.getByRole('menuitem', { name: 'Editar', exact: true }).click()
  await page.getByRole('dialog', { name, exact: true }).waitFor()
}

export async function openInviteDialog(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Convidar', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Convidar membro', exact: true })
  await dialog.waitFor()
  return dialog
}

export async function fillInvite(
  dialog: Locator,
  input: { name: string; mobile: string; role: 'Profissional' | 'Recepção' | 'Gerente' },
): Promise<void> {
  await dialog.getByRole('textbox', { name: /^Nome/ }).fill(input.name)
  await dialog.getByLabel(/^WhatsApp/).fill(input.mobile)
  await dialog.getByRole('radio', { name: new RegExp(`^${input.role}`) }).click()
}

export const sendInviteButton = (dialog: Locator): Locator =>
  dialog.getByRole('button', { name: 'Enviar pelo WhatsApp', exact: true })
