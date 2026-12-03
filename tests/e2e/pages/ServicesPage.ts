import type { Locator, Page } from '@playwright/test'

export class ServicesPage {
  constructor(private readonly page: Page) {}

  async gotoNew(): Promise<void> {
    await this.page.goto('/catalog/new?kind=service')
  }

  async gotoById(serviceId: string): Promise<void> {
    await this.page.goto(`/catalog?edit=${serviceId}`)
  }

  nameField(): Locator {
    return this.page.getByRole('textbox', { name: /nome/i })
  }

  saveButton(): Locator {
    return this.page.getByRole('dialog').getByRole('button', { name: /salvar/i })
  }

  professionalsSelect(): Locator {
    return this.page.getByRole('combobox', { name: 'Profissionais que executam', exact: true })
  }

  professionalOption(name: string): Locator {
    return this.page.getByRole('menuitemcheckbox', { name, exact: true })
  }

  async toggleProfessionals(...names: string[]): Promise<void> {
    await this.professionalsSelect().click()
    for (const name of names) await this.professionalOption(name).click()
    await this.page.keyboard.press('Escape')
  }
}
