import { expect, type Locator } from '@playwright/test'

export async function fillStable(locator: Locator, value: string): Promise<void> {
  const chars = value.replace(/\W/g, '').split('')
  const masked = new RegExp('^\\W*' + chars.map(escapeRegExp).join('\\W*') + '\\W*$')
  await locator.fill(value)
  await expect(locator).toHaveValue(masked)
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function checkStable(locator: Locator): Promise<void> {
  await locator.check()
  await expect(locator).toBeChecked()
}

export async function uncheckStable(locator: Locator): Promise<void> {
  await locator.uncheck()
  await expect(locator).not.toBeChecked()
}
