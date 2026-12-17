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

  async openEdit(): Promise<Locator> {
    await this.gotoActive()
    return this.section()
  }

  async saveEdit(): Promise<void> {
    await this.field(/^Nome\*?$/).press('Enter')
    await expect(this.page.getByText('Unidade atualizada').first()).toBeVisible({ timeout: 10_000 })
  }

  bookingGroup(): Locator {
    return this.section()
      .locator('[data-slot="settings-group"]')
      .filter({ has: this.page.getByRole('heading', { name: /^Agendamento online/ }) })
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
