import { expect, type Locator, type Page } from '@playwright/test'
import { accountMenuTrigger, openNewUnitFromMenu } from '../helpers/context-menu'

export class UnitsPage {
  constructor(private readonly page: Page) {}

  section(): Locator {
    return this.page.getByRole('dialog').getByRole('region', { name: 'Unidade' })
  }

  field(name: string | RegExp): Locator {
    return this.section().getByRole('textbox', { name })
  }

  async gotoActive(expectedName?: string): Promise<void> {
    await this.page.goto('/orders')
    await expect(accountMenuTrigger(this.page)).toBeVisible()
    await this.page.evaluate(() => {
      window.location.hash = '#settings/units'
    })
    await expect(this.section()).toBeVisible()
    if (expectedName) await expect(this.field(/^Nome\*?$/)).toHaveValue(expectedName)
  }

  async gotoNew(): Promise<void> {
    await this.page.goto('/orders')
    await openNewUnitFromMenu(this.page)
    await this.page.getByRole('dialog').waitFor()
  }

  async gotoById(unitId: string): Promise<void> {
    await this.page.goto(`/units/${unitId}`)
  }

  editDialog(): Locator {
    return this.page.getByRole('dialog', { name: 'Editar unidade' })
  }

  async openEdit(unitId: string): Promise<Locator> {
    await this.gotoById(unitId)
    await this.page.getByRole('button', { name: 'Editar', exact: true }).click()
    const dialog = this.editDialog()
    await dialog.waitFor()
    return dialog
  }

  async saveEdit(): Promise<void> {
    const dialog = this.editDialog()
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).click()
    await dialog.waitFor({ state: 'hidden', timeout: 10_000 })
  }

  nameField(): Locator {
    return this.page.getByRole('textbox', { name: /nome da unidade/i })
  }

  whatsappField(): Locator {
    return this.page.getByRole('textbox', { name: 'WhatsApp' })
  }

  saveButton(): Locator {
    return this.page.getByRole('button', { name: /salvar/i })
  }
}
