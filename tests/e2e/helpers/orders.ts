import type { Page } from '@playwright/test'
import { chooseOption, chooseOptionByIndex } from './select'

export const SALE_SELLER = /^(Executor|Vendedor|Profissional)$/

export async function addCatalogItemToOrder(
  page: Page,
  itemName: string,
  opts: { attributionName?: string; attributionIndex?: number } = {},
): Promise<void> {
  await chooseOption(page, 'Item do catálogo', itemName)
  await page.getByRole('button', { name: 'Adicionar item' }).click()
  if (opts.attributionName != null) {
    await chooseOption(page, SALE_SELLER, opts.attributionName)
  } else if (opts.attributionIndex != null) {
    await chooseOptionByIndex(page, SALE_SELLER, opts.attributionIndex)
  }
}

/**
 * @remarks "Salvar" saves and then closes the sale, navigating to the list. Waiting for that
 * navigation keeps a following goto/reload from racing it (a reload before it lands reloads
 * the sale, after it reloads the list).
 */
export async function saveOrderAndClose(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForURL((url) => url.pathname === '/orders')
}
