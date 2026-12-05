import { expect, test } from '../fixtures'
import { chooseOption } from '../helpers/select'
import { seedCustomer, seedOpenOrder, uniqueWhatsapp } from '../helpers/session'

test.describe('Venda — salvar só no Done, descartar ao fechar', () => {
  test('Done só habilita com alteração; fechar pede confirmação e descarta de verdade', async ({
    org,
    authedPage: page,
  }) => {
    const customerId = await seedCustomer(org.orgId, {
      name: 'Cliente Original',
      mobile: uniqueWhatsapp(),
    })
    await seedCustomer(org.orgId, { name: 'Cliente Trocado', mobile: uniqueWhatsapp() })
    await seedOpenOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId,
      attributedUserId: org.uid,
    })

    await page.goto('/orders')
    await page.getByRole('link', { name: /Cliente Original/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Cliente Original' })
    await expect(dialog).toBeVisible()
    const save = page.getByRole('dialog').getByRole('button', { name: 'Salvar' })
    await expect(save).toBeDisabled()

    await chooseOption(page, 'Cliente', /Cliente Trocado/)
    await expect(page.getByRole('dialog', { name: 'Cliente Trocado' })).toBeVisible()
    await expect(save).toBeEnabled()

    const closeButton = page.getByRole('dialog').getByRole('button', { name: 'Close' })
    await closeButton.click()
    const confirm = page.getByRole('alertdialog', { name: 'Descartar alterações?' })
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Continuar editando' }).click()
    await expect(page.getByRole('dialog', { name: 'Cliente Trocado' })).toBeVisible()

    await closeButton.click()
    await confirm.getByRole('button', { name: 'Descartar' }).click()
    await expect(page).toHaveURL(/\/orders(\?.*)?$/)

    await page.getByRole('link', { name: /Cliente Original/ }).click()
    await expect(page.getByRole('dialog', { name: 'Cliente Original' })).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Salvar' })).toBeDisabled()
  })

  test('fechar sem alterações não pede confirmação', async ({ org, authedPage: page }) => {
    const customerId = await seedCustomer(org.orgId, {
      name: 'Cliente Intacto',
      mobile: uniqueWhatsapp(),
    })
    await seedOpenOrder({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      customerId,
      attributedUserId: org.uid,
    })

    await page.goto('/orders')
    await page.getByRole('link', { name: /Cliente Intacto/ }).click()
    await expect(page.getByRole('dialog', { name: 'Cliente Intacto' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/orders(\?.*)?$/)
  })
})
