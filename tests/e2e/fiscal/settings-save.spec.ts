import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { FAKE_SEFAZ_SERIES, seedFiscalUnit } from '../helpers/fiscal'
import { FiscalSettingsPage } from '../pages'

const FISCAL_ORG = {
  unitCount: 1,
  memberOperationCount: 1,
  memberOperationOperationalStatus: 'operational',
  hasBusinessHours: true,
  slotMinutes: 30,
} as const

async function watchValues(page: Page, selector: string): Promise<void> {
  await page.evaluate((target) => {
    const seen: string[] = []
    Reflect.set(window, '__seenValues', seen)
    const tick = () => {
      const input = document.querySelector(target)
      const value = input instanceof HTMLInputElement ? input.value : ''
      if (seen.at(-1) !== value) seen.push(value)
      requestAnimationFrame(tick)
    }
    tick()
  }, selector)
}

async function seenValues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen: unknown = Reflect.get(window, '__seenValues')
    return Array.isArray(seen) ? seen.map(String) : []
  })
}

async function saveSeries(page: Page, settings: Locator, series: string): Promise<void> {
  const input = settings.getByLabel('Série')
  await input.fill(series)
  await watchValues(page, '#nfce-series')
  const save = settings.getByRole('button', { name: 'Salvar' })
  await save.click()
  await expect(page.getByText('Configuração salva').last()).toBeVisible()
  await expect(save).toBeEnabled()
  await expect(input).toHaveValue(series)
  await expect(input).toBeEnabled()
  expect(await seenValues(page)).toEqual([series])
}

test.describe('Configurações fiscais: salvar mantém o valor digitado (#472)', () => {
  test.use({ orgInput: FISCAL_ORG })

  test('trocar a série da NFC-e e voltar salva as duas vezes sem piscar', async ({
    org,
    authedPage,
  }) => {
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const original = String(FAKE_SEFAZ_SERIES.authorizes)
    const changed = String(FAKE_SEFAZ_SERIES.authorizes + 1)

    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    const settings = fiscal.group('NFC-e (cupom fiscal)')
    await expect(settings.getByLabel('Série')).toHaveValue(original)

    await saveSeries(authedPage, settings, changed)
    await saveSeries(authedPage, settings, original)

    await fiscal.goto()
    await expect(fiscal.group('NFC-e (cupom fiscal)').getByLabel('Série')).toHaveValue(original)
  })
})
