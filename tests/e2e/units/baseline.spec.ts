import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { chooseUnit, openNewUnitFromMenu } from '../helpers/context-menu'
import { createUnitViaWizard } from '../helpers/forms'
import { enterUnitsAfterCreate, seedUnit } from '../helpers/session'

async function dismissUnitInterstitialIfPresent(page: Page): Promise<void> {
  await enterUnitsAfterCreate(page)
}

test.describe('Units — baseline (#17)', () => {
  test.describe('empty org', () => {
    test.use({ orgInput: { unitCount: 0 } })

    test('render + empty state (/units → /organizations)', async ({ authedPage }) => {
      await authedPage.goto('/units')
      await expect(authedPage).toHaveURL(/#settings\/units$/)
      await expect(authedPage.getByText('Nenhuma unidade selecionada.')).toBeVisible()
    })
  })

  test('criar pelo fluxo real → listar → editar → excluir', async ({ authedPage }) => {
    await authedPage.route('**/api/postal-code/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          postalCode: '01310100',
          state: 'SP',
          city: 'São Paulo',
          neighborhood: 'Bela Vista',
          street: 'Avenida Paulista',
        }),
      }),
    )
    const ts = Date.now().toString()
    const name = `Unidade Baseline ${ts}`
    const edited = `${name} Editada`

    await authedPage.goto('/orders')
    await openNewUnitFromMenu(authedPage)
    const createDialog = authedPage.getByRole('dialog')
    await expect(createDialog.getByText('Passo 1 de 4')).toBeVisible()
    await createUnitViaWizard(createDialog, {
      name,
      username: `un-${ts.slice(-9)}`,
      whatsapp: `119${ts.slice(-8)}`,
      number: '123',
    })
    await dismissUnitInterstitialIfPresent(authedPage)
    await expect(authedPage).toHaveURL(/#settings\/units$/)
    const section = authedPage.getByRole('dialog').getByRole('region', { name: 'Unidade' })
    await expect(section.getByRole('textbox', { name: /^Nome\*?$/ })).toHaveValue(name)

    const nameField = section.getByRole('textbox', { name: /^Nome\*?$/ })
    await nameField.fill(edited)
    await nameField.press('Enter')
    await expect(authedPage.getByText('Unidade atualizada')).toBeVisible()
    await expect(nameField).toHaveValue(edited)

    await section.getByRole('button', { name: 'Excluir' }).click()
    const delDialog = authedPage.getByRole('alertdialog')
    await delDialog.getByRole('textbox').fill(edited)
    await delDialog.getByRole('button', { name: 'Excluir' }).click()
    await expect(nameField).not.toHaveValue(edited)
  })

  test('unidade mínima (sem endereço/horário configurados) renderiza e exclui', async ({
    org,
    authedPage,
  }) => {
    await seedUnit(org.orgId, { name: 'Unidade Legada' })

    await authedPage.goto('/orders')
    await chooseUnit(authedPage, 'Unidade Legada')
    await authedPage.goto('/orders#settings/units')
    const section = authedPage.getByRole('dialog').getByRole('region', { name: 'Unidade' })
    await expect(section.getByRole('textbox', { name: /^Nome\*?$/ })).toHaveValue('Unidade Legada')

    await section.getByRole('button', { name: 'Excluir' }).click()
    const legadaDialog = authedPage.getByRole('alertdialog')
    await legadaDialog.getByRole('textbox').fill('Unidade Legada')
    await legadaDialog.getByRole('button', { name: 'Excluir' }).click()
    await expect(section.getByRole('textbox', { name: /^Nome\*?$/ })).not.toHaveValue(
      'Unidade Legada',
    )
  })

  test('em uso: 1 verbo "Excluir" vira soft-delete (some da ativa)', async ({ authedPage }) => {
    await authedPage.goto('/units')
    const section = authedPage.getByRole('dialog').getByRole('region', { name: 'Unidade' })
    await expect(section.getByRole('textbox', { name: /^Nome\*?$/ })).toHaveValue('Unidade 1')
    await expect(authedPage.getByRole('button', { name: 'Arquivar' })).toHaveCount(0)

    await section.getByRole('button', { name: 'Excluir' }).click()
    const dialog = authedPage.getByRole('alertdialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(/profissional ativo ou agendamento futuro/i)).toBeVisible()
    await dialog.getByRole('textbox').fill('Unidade 1')
    await dialog.getByRole('button', { name: 'Excluir' }).click()

    await expect(section.getByRole('textbox', { name: /^Nome\*?$/ })).not.toHaveValue('Unidade 1')
  })

  test('livre: "Excluir" hard-delete remove de vez (sem referências)', async ({ authedPage }) => {
    await authedPage.route('**/api/postal-code/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          postalCode: '01310100',
          state: 'SP',
          city: 'São Paulo',
          neighborhood: 'Bela Vista',
          street: 'Avenida Paulista',
        }),
      }),
    )
    const ts = Date.now().toString()
    const name = `Unidade Livre ${ts}`
    await authedPage.goto('/orders')
    await openNewUnitFromMenu(authedPage)
    const createDialog = authedPage.getByRole('dialog')
    await createUnitViaWizard(createDialog, {
      name,
      username: `liv-${ts.slice(-9)}`,
      whatsapp: `119${ts.slice(-8)}`,
      number: '123',
    })
    await dismissUnitInterstitialIfPresent(authedPage)
    const section = authedPage.getByRole('dialog').getByRole('region', { name: 'Unidade' })
    await expect(section.getByRole('textbox', { name: /^Nome\*?$/ })).toHaveValue(name)

    await section.getByRole('button', { name: 'Excluir' }).click()
    const livreDialog = authedPage.getByRole('alertdialog')
    await livreDialog.getByRole('textbox').fill(name)
    await livreDialog.getByRole('button', { name: 'Excluir' }).click()
    await expect(section.getByRole('textbox', { name: /^Nome\*?$/ })).not.toHaveValue(name)
  })
})
