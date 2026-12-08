import { expect, test } from '../fixtures'
import { createUnitViaWizard } from '../helpers/forms'
import { enterUnitsAfterCreate } from '../helpers/session'
import { UnitsPage } from '../pages'

test.describe('Unidades — WhatsApp', () => {
  test.describe('CRUD com 1 unidade', () => {
    test.use({ orgInput: { unitCount: 1 } })

    test('WhatsApp cadastrado é editável na página de detalhe', async ({ authedPage }) => {
      const units = new UnitsPage(authedPage)
      await units.gotoActive('Unidade 1')
      await expect(units.field('WhatsApp')).toHaveValue('(11) 90000-0000')
    })

    test('criar unidade persiste WhatsApp normalizado', async ({ authedPage }) => {
      const units = new UnitsPage(authedPage)
      await units.gotoNew()
      const dialog = authedPage.getByRole('dialog')
      await createUnitViaWizard(dialog, {
        name: 'Filial Centro',
        whatsapp: '11955554444',
        email: 'centro@e2e.test',
      })

      await enterUnitsAfterCreate(authedPage)
      await units.gotoActive('Filial Centro')
      await expect(units.field('WhatsApp')).toHaveValue('(11) 95555-4444')
    })

    test('wizard bloqueia o avanço enquanto o WhatsApp não normaliza', async ({ authedPage }) => {
      const units = new UnitsPage(authedPage)
      await units.gotoNew()
      const dialog = authedPage.getByRole('dialog')
      await dialog.getByRole('textbox', { name: /^Nome\*?$/ }).fill('Filial Bad WA')
      const whatsapp = dialog.getByRole('textbox', { name: 'WhatsApp' })
      await whatsapp.fill('abc')

      await expect(whatsapp).toHaveValue('')
      await expect(dialog.getByRole('button', { name: 'Continuar' })).toBeDisabled()
      await expect(authedPage.getByRole('dialog')).toBeVisible()
    })
  })
})
