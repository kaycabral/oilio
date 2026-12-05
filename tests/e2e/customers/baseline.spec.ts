import { randomUUID } from 'node:crypto'

import { expect, test } from '../fixtures'
import { listItem, rowAction } from '../helpers/list'
import {
  patchUser,
  seedCustomer,
  seedCustomerShadowForUser,
  uniqueWhatsapp,
} from '../helpers/session'

const DEGENERATE_NAME = `Avulso ${randomUUID().slice(0, 8)}`

async function seedDegenerateCustomer(orgId: string): Promise<string> {
  const userId = `e2e-bare-user-${randomUUID()}`
  const customerId = await seedCustomerShadowForUser(orgId, userId)
  await patchUser(userId, { display_name: DEGENERATE_NAME }, new Date().toISOString())
  return customerId
}

test.describe('Customers — baseline (#17)', () => {
  test('render + empty state', async ({ authedPage }) => {
    await authedPage.goto('/customers')
    await expect(authedPage.getByText('Nenhum cliente cadastrado')).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Novo cliente' })).toBeVisible()
    await expect(authedPage.getByRole('heading', { name: 'Clientes' })).toBeHidden()
  })

  test('convidar pelo fluxo real gera link contextual (sem digitar PII do cliente)', async ({
    authedPage,
  }) => {
    await authedPage.goto('/customers')
    await authedPage.getByRole('button', { name: 'Novo cliente' }).click()
    const dialog = authedPage.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Novo cliente' })).toBeVisible()
    await dialog.locator('input[name="whatsapp"]').fill(`119${Date.now().toString().slice(-8)}`)
    await expect(dialog.getByRole('button', { name: 'Enviar convite pelo WhatsApp' })).toBeEnabled()
  })

  test('listar → editar → excluir (cliente materializado)', async ({ org, authedPage }) => {
    await seedCustomer(org.orgId, {
      name: 'Cliente Baseline',
      mobile: uniqueWhatsapp(),
    })

    await authedPage.goto('/customers')
    await expect(authedPage.getByText('Cliente Baseline')).toBeVisible({ timeout: 5000 })

    await rowAction(authedPage, /Cliente Baseline/, 'Editar')
    const edit = authedPage.getByRole('dialog')
    await edit.locator('input[name="name"]').fill('Cliente Baseline Editado')
    await edit.getByRole('button', { name: 'Salvar' }).click()
    await expect(edit).toBeHidden()
    await expect(authedPage).toHaveURL(/\/customers(\?.*)?$/)
    await expect(authedPage.getByText('Cliente Baseline Editado')).toBeVisible()

    await rowAction(authedPage, /Cliente Baseline/, 'Excluir')
    const dialog = authedPage.getByRole('alertdialog')
    await dialog.getByRole('textbox').fill('Cliente Baseline Editado')
    await dialog.getByRole('button', { name: 'Excluir' }).click()
    await expect(listItem(authedPage, /Cliente Baseline/)).toBeHidden({
      timeout: 5000,
    })
  })

  test('dado degenerado (cliente avulso sem WhatsApp, tags nem conta) renderiza e exclui', async ({
    org,
    authedPage,
  }) => {
    await seedDegenerateCustomer(org.orgId)

    await authedPage.goto('/customers')
    await expect(authedPage.getByRole('heading', { name: 'Clientes' })).toBeVisible()
    await expect(authedPage.getByText(DEGENERATE_NAME)).toBeVisible()

    await rowAction(authedPage, DEGENERATE_NAME, 'Excluir')
    const dialog = authedPage.getByRole('alertdialog')
    await dialog.getByRole('textbox').fill(DEGENERATE_NAME)
    await dialog.getByRole('button', { name: 'Excluir' }).click()
    await expect(listItem(authedPage, DEGENERATE_NAME)).toBeHidden({
      timeout: 5000,
    })
  })
})
