import { expect, type Locator, type Page } from '@playwright/test'
import { accountMenuTrigger } from '../helpers/context-menu'

export class FiscalSettingsPage {
  constructor(private readonly page: Page) {}

  section(): Locator {
    return this.page.getByRole('dialog').getByRole('region', { name: 'Notas fiscais' })
  }

  group(title: string | RegExp): Locator {
    return this.section()
      .locator('[data-slot="settings-group"]')
      .filter({ has: this.page.getByRole('heading', { name: title }) })
  }

  async expand(scope: Locator, title: string): Promise<void> {
    const trigger = scope.getByRole('button', { name: title })
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  }

  async goto(): Promise<void> {
    await this.page.goto('/orders')
    await expect(accountMenuTrigger(this.page)).toBeVisible()
    await this.page.evaluate(() => {
      window.location.hash = '#settings/fiscal'
    })
    await expect(this.section()).toBeVisible()
  }

  async gotoRegistry(): Promise<void> {
    await this.goto()
    await this.section().getByRole('tab', { name: 'Do negócio' }).click()
  }
}
