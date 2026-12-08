import { expect, test } from '../fixtures'
import { chooseUnit } from '../helpers/context-menu'
import { UnitsPage } from '../pages'

test.describe('Unidade — horários com páginas mantidas (#85)', () => {
  test.use({ orgInput: { unitCount: 2, hasBusinessHours: true } })

  test('clicar no rótulo "Segunda" da unidade B alterna o interruptor visível', async ({
    authedPage,
  }) => {
    await authedPage.goto('/organizations')
    await expect(authedPage).toHaveURL(/\/select-unit$/)
    await authedPage.getByRole('button', { name: 'Unidade 1' }).click()
    await expect(authedPage).toHaveURL(/\/agenda$/)

    const units = new UnitsPage(authedPage)
    await units.gotoActive('Unidade 1')
    const monday = units.section().getByRole('switch', { name: 'Segunda', exact: true })
    await expect(monday).toBeChecked()

    await authedPage.keyboard.press('Escape')
    await chooseUnit(authedPage, 'Unidade 2')
    await units.gotoActive('Unidade 2')
    await expect(monday).toBeChecked()

    await units
      .section()
      .locator('label')
      .filter({ hasText: /^Segunda$/ })
      .click()
    await expect(monday).not.toBeChecked()

    const duplicated = await authedPage.evaluate(() => {
      const seen = new Map<string, number>()
      for (const el of document.querySelectorAll('form [id]')) {
        seen.set(el.id, (seen.get(el.id) ?? 0) + 1)
      }
      return [...seen].filter(([, n]) => n > 1).map(([id]) => id)
    })
    expect(duplicated).toEqual([])
  })
})
