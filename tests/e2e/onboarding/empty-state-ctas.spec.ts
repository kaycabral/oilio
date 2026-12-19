import { expect, test } from '../fixtures'

const AREAS = [
  { path: '/plans', cta: 'Novo plano', dialog: 'Novo plano', title: /nenhum plano/i },
] as const

const CATALOG_KINDS = [
  { kind: 'service', durationVisible: true },
  { kind: 'product', durationVisible: false },
] as const

test.describe('Empty-state CTAs — core areas (#987)', () => {
  test.use({
    orgInput: { unitCount: 1, memberOperationCount: 0 },
  })

  for (const area of AREAS) {
    test(`${area.path}: empty state shows a CTA that opens the real create flow`, async ({
      authedPage,
    }) => {
      await authedPage.goto(area.path)

      await expect(authedPage.getByText(area.title)).toBeVisible()
      const cta = authedPage.getByRole('button', { name: area.cta }).first()
      await expect(cta).toBeVisible()

      await cta.click()
      await expect(authedPage.getByRole('dialog', { name: area.dialog })).toBeVisible()
    })
  }

  for (const { kind, durationVisible } of CATALOG_KINDS) {
    test(`/catalog?kind=${kind}: empty state CTA opens the new item dialog`, async ({
      authedPage,
    }) => {
      await authedPage.goto(`/catalog?kind=${kind}`)
      await expect(authedPage.getByText(/nenhum item no catálogo/i)).toBeVisible()
      await authedPage.getByRole('button', { name: 'Novo item' }).first().click()
      const dialog = authedPage.getByRole('dialog', { name: 'Novo item' })
      await expect(dialog).toBeVisible()
      await expect(dialog.locator('input[name="durationMinutes"]')).toHaveCount(
        durationVisible ? 1 : 0,
      )
    })
  }

  test('/catalog: an empty catalog keeps scanning in the toolbar only', async ({ authedPage }) => {
    await authedPage.goto('/catalog')
    await expect(authedPage.getByText(/nenhum item no catálogo/i)).toBeVisible()
    await expect(authedPage.getByRole('button', { name: /Escanear produtos/ })).toHaveCount(0)
    await authedPage.getByRole('button', { name: 'Novo', exact: true }).click()
    await authedPage.getByRole('menuitem', { name: 'Escanear produtos' }).click()
    await expect(authedPage).toHaveURL(/\/catalog\/scan$/)
    await expect(authedPage.getByLabel('Código de barras')).toBeFocused()
  })

  test('/customers: empty state CTA opens the new customer dialog', async ({ authedPage }) => {
    await authedPage.goto('/customers')
    await expect(authedPage.getByText(/nenhum cliente/i)).toBeVisible()
    await authedPage.getByRole('button', { name: 'Novo cliente' }).click()
    const dialog = authedPage.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Novo cliente' })).toBeVisible()
    await expect(dialog.locator('input[name="whatsapp"]')).toBeVisible()
  })
})
