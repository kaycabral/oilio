import { expect, type Locator, type Page } from '@playwright/test'

function pageOf(scope: Page | Locator): Page {
  return 'page' in scope ? scope.page() : scope
}

export async function chooseOption(
  scope: Page | Locator,
  comboboxName: string | RegExp,
  optionName: string | RegExp,
): Promise<void> {
  await scope.getByRole('combobox', { name: comboboxName }).click()
  await pageOf(scope).getByRole('option', { name: optionName }).click()
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function filtersButton(page: Page): Locator {
  return page
    .getByRole('button', { name: /^Filtros/ })
    .filter({ visible: true })
    .first()
}

function filterRow(page: Page, filterLabel: string): Locator {
  return page.getByRole('menuitem', { name: new RegExp(`^${escapeRegExp(filterLabel)}`) })
}

async function openFilter(page: Page, filterLabel: string): Promise<'submenu' | 'flat'> {
  await filtersButton(page).click()
  await page.getByRole('menu').first().waitFor()
  if ((await filterRow(page, filterLabel).count()) === 0) return 'flat'
  await filterRow(page, filterLabel).click()
  return 'submenu'
}

export async function chooseFilter(
  page: Page,
  filterLabel: string,
  optionName: string | RegExp,
): Promise<void> {
  const layout = await openFilter(page, filterLabel)
  await page.getByRole('menuitemradio', { name: optionName, exact: true }).click()
  if (layout === 'flat') await page.keyboard.press('Escape')
}

export async function expectFilterValue(
  page: Page,
  filterLabel: string,
  value: string,
): Promise<void> {
  await filtersButton(page).click()
  await page.getByRole('menu').first().waitFor()
  if ((await filterRow(page, filterLabel).count()) > 0) {
    await expect(filterRow(page, filterLabel)).toContainText(value)
  } else {
    await expect(page.getByRole('menuitemradio', { name: value, exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  }
  await page.keyboard.press('Escape')
}

export async function filterOptions(page: Page, filterLabel: string): Promise<Locator> {
  await openFilter(page, filterLabel)
  return page.getByRole('menuitemradio')
}

export async function chooseOptionByIndex(
  scope: Page | Locator,
  comboboxName: string | RegExp,
  index: number,
): Promise<void> {
  await scope.getByRole('combobox', { name: comboboxName }).click()
  await pageOf(scope).getByRole('option').nth(index).click()
}

type PaymentMethod = 'cash' | 'credit_card' | 'debit_card' | 'pix'

const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  pix: 'PIX',
}

export async function choosePaymentMethod(
  scope: Page | Locator,
  method: PaymentMethod,
): Promise<void> {
  await chooseOption(scope, 'Forma de pagamento', PAYMENT_METHOD_LABEL[method])
}
