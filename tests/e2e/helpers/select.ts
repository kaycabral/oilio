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

export async function chooseFilter(
  page: Page,
  filterLabel: string,
  optionName: string | RegExp,
): Promise<void> {
  await filtersButton(page).click()
  await filterRow(page, filterLabel).click()
  await page.getByRole('menuitemradio', { name: optionName, exact: true }).click()
}

export async function expectFilterValue(
  page: Page,
  filterLabel: string,
  value: string,
): Promise<void> {
  await filtersButton(page).click()
  await expect(filterRow(page, filterLabel)).toContainText(value)
  await page.keyboard.press('Escape')
}

export async function filterOptions(page: Page, filterLabel: string): Promise<Locator> {
  await filtersButton(page).click()
  await filterRow(page, filterLabel).click()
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
