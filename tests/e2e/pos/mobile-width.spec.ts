import { expect, test } from '../fixtures'

const IPHONE_13_WIDTH = 390

test.describe('checkout mode on a phone', () => {
  test('fits the screen width without scrolling sideways (#458)', async ({ authedPage: page }) => {
    await page.setViewportSize({ width: IPHONE_13_WIDTH, height: 844 })
    await page.goto('/pos')
    await expect(
      page.getByRole('combobox', { name: 'Código de barras ou nome do produto' }),
    ).toBeVisible()

    for (const region of [
      page.getByRole('region', { name: 'Venda em andamento' }),
      page.getByRole('complementary', { name: 'Pagamento' }),
    ]) {
      const box = await region.boundingBox()
      expect(box).not.toBeNull()
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(IPHONE_13_WIDTH)
    }
  })
})
