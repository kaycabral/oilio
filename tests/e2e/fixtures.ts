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
  await page.waitForFunction(everyControlHydrated)
}

/** @remarks `cacheComponents` keeps client-visited routes mounted but hidden (`<Activity>`), so the previous page's text stays in the DOM; `getByRole` already skips hidden nodes, so text, label and placeholder queries match only what the user sees too. */
function seeOnlyVisible(page: Page): void {
  const getByText = page.getByText.bind(page)
  const getByLabel = page.getByLabel.bind(page)
  const getByPlaceholder = page.getByPlaceholder.bind(page)
  page.getByText = (text, options) => getByText(text, options).filter({ visible: true })
  page.getByLabel = (text, options) => getByLabel(text, options).filter({ visible: true })
  page.getByPlaceholder = (text, options) =>
    getByPlaceholder(text, options).filter({ visible: true })
}

/** @remarks The root marker fires when the React root hydrates, but a route's streamed Suspense boundary (`loading.tsx`) hydrates in a later commit and a click in between is lost; React stamps `__reactProps$*` on a node once it hydrates. Hidden inputs are skipped: React writes the `$ACTION_*` fields of server-action forms as plain HTML that never hydrates. */
function everyControlHydrated(): boolean {
  const controls = document.querySelectorAll(
    'button, a[href], input:not([type="hidden"]), select, textarea, [role]',
  )
  return Array.from(controls).every((el) =>
    Object.keys(el).some((key) => key.startsWith('__reactProps$')),
  )
}

const hardened = new WeakSet<Page>()

/** @remarks Every page a spec drives (the default one and any opened from a new context) waits for hydration on load and queries only what the user can see. */
function harden(page: Page): void {
  if (hardened.has(page)) return
  hardened.add(page)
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
  seeOnlyVisible(page)
}

export const test = base.extend<OrgFixtures, { hardenedBrowser: void }>({
  hardenedBrowser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser)
      browser.newContext = async (options) => {
        const context = await newContext(options)
        context.on('page', harden)
        return context
      }
      await use()
    },
    { scope: 'worker', auto: true },
  ],

  context: async ({ context }, use) => {
    context.on('page', harden)
    await use(context)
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
