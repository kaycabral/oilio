import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'

async function openAccountEntry(page: Page) {
  const desktopTrigger = page.getByRole('button', { name: 'Conta' }).filter({ visible: true })
  const phoneMenu = page.getByRole('button', { name: 'Abrir menu' }).filter({ visible: true })
  await expect(desktopTrigger.or(phoneMenu).first()).toBeVisible()
  if ((await desktopTrigger.count()) > 0) {
    await desktopTrigger.first().click()
    return
  }
  await phoneMenu.first().click()
  await page
    .getByRole('button', { name: 'Configurações' })
    .filter({ visible: true })
    .first()
    .click()
}

test.use({ viewport: { width: 820, height: 1180 } })

test.describe('PWA — UserMenu sobrevive ao reload no tablet', { tag: '@critical' }, () => {
  test('o trigger Conta (UserMenu) continua acessível após F5', async ({ authedPage }) => {
    await authedPage.goto('/agenda')
    await expect(authedPage).toHaveURL(/\/agenda$/)

    const footer = authedPage.locator('[data-sidebar="footer"]')
    const accountTrigger = footer.getByRole('button', { name: 'Conta' })
    await expect(accountTrigger).toBeVisible()

    await authedPage.reload()
    await expect(authedPage).toHaveURL(/\/agenda$/)

    await expect(accountTrigger).toBeVisible()
    await accountTrigger.click()
    await expect(authedPage.getByRole('menuitem', { name: /Configurações/ })).toBeVisible()
  })

  for (const width of [760, 767, 768, 769, 820]) {
    test(`o menu de conta é sempre alcançável na largura ${width}px (limiar md)`, async ({
      authedPage,
    }) => {
      await authedPage.setViewportSize({ width, height: 900 })
      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/agenda$/)

      await openAccountEntry(authedPage)
      await expect(
        authedPage
          .getByRole('menuitem', { name: /Configurações/ })
          .or(authedPage.getByRole('dialog', { name: /Configurações/ })),
      ).toBeVisible()
    })
  }

  test.fixme(
    'menu de conta sobrevive à divergência innerWidth-vs-CSS no limiar (repro do device)',
    {
      annotation: {
        type: 'issue',
        description: 'https://github.com/kaycabral/oilio/issues/127',
      },
    },
    async ({ authedPage }) => {
      await authedPage.setViewportSize({ width: 768, height: 900 })
      await authedPage.addInitScript(() => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => 767 })
      })
      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/agenda$/)

      const reached = authedPage
        .getByRole('menuitem', { name: /Configurações/ })
        .or(authedPage.getByRole('dialog', { name: /Configurações/ }))
      await expect(async () => {
        await authedPage.keyboard.press('Escape')
        await openAccountEntry(authedPage)
        await expect(reached).toBeVisible({ timeout: 3000 })
      }).toPass({ timeout: 25_000 })
    },
  )
})
