import { expect, type Page } from '@playwright/test'

export const accountMenuTrigger = (page: Page) => page.getByRole('button', { name: 'Conta' })

export async function expectContextSwitch(page: Page, interactive: boolean): Promise<void> {
  await accountMenuTrigger(page).click()
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem', { name: /Configurações/ })).toBeVisible()
  const switchers = menu
    .getByRole('menuitemradio', { disabled: false })
    .or(menu.getByRole('menuitem', { name: /^Trocar negócio/ }))
  if (interactive) await expect(switchers.first()).toBeVisible()
  else await expect(switchers).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
}

export async function chooseOrg(page: Page, name: string): Promise<void> {
  await page.getByRole('menuitem', { name: /^Trocar negócio/ }).click()
  await page.getByRole('menuitemradio', { name }).click()
}

export async function openNewUnitFromMenu(page: Page): Promise<void> {
  await accountMenuTrigger(page).click()
  await page
    .getByRole('menu')
    .getByRole('menuitem', { name: /^Nova unidade/ })
    .click()
}

export async function chooseUnit(page: Page, name: string): Promise<void> {
  await accountMenuTrigger(page).click()
  const menu = page.getByRole('menu').first()
  await expect(menu.getByRole('menuitem', { name: /Configurações/ })).toBeVisible()
  const quick = menu.getByRole('menuitemradio', { name, exact: true })
  if ((await quick.count()) === 0) {
    await menu.getByRole('menuitem', { name: /^Todas as unidades/ }).click()
  }
  await page.getByRole('menuitemradio', { name, exact: true }).first().click()
  await expect(accountMenuTrigger(page)).toContainText(name)
}
