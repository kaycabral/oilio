import { test as base, expect, type Page, type Response } from '@playwright/test'
import {
  seedOrg,
  signInAndAttachSession,
  type SeedOrgInput,
  type SeededOrg,
} from './helpers/session'

type OrgFixtures = {
  orgInput: SeedOrgInput
  org: SeededOrg
  authedPage: Page
}

async function waitForHydration(page: Page, response: Response | null): Promise<void> {
  const html = response?.headers()['content-type']?.includes('text/html') ?? false
  if (!html) return
  await page.locator('html[data-hydrated="true"]').waitFor({ state: 'attached' })
}

export const test = base.extend<OrgFixtures>({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page)
    const reload = page.reload.bind(page)
    page.goto = async (url, options) => {
      const response = await goto(url, options)
      await waitForHydration(page, response)
      return response
    }
    page.reload = async (options) => {
      const response = await reload(options)
      await waitForHydration(page, response)
      return response
    }
    await use(page)
  },

  orgInput: [{}, { option: true }],

  org: async ({ orgInput }, use) => {
    const seed = await seedOrg(orgInput)
    await use(seed)
  },

  authedPage: async ({ context, page, org, baseURL }, use) => {
    await signInAndAttachSession(context, org.email, org.password, baseURL ?? undefined)
    await use(page)
  },
})

export { expect }
