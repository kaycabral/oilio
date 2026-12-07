import type { Locator, Page } from '@playwright/test'

export class UnitsPage {
  constructor(private readonly page: Page) {}

  async gotoList(): Promise<void> {
    await this.page.goto('/orders#settings/units')
  }

  async gotoNew(): Promise<void> {
    await this.page.goto('/orders#settings/units')
    await this.page.getByRole('button', { name: '+ Nova unidade' }).click()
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
