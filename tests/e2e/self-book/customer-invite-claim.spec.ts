import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { fillBirthDate } from '../helpers/forms'
import {
  readUser,
  rowsByOrg,
  seedAuthUser,
  seedCustomerShadowForUser,
  seedOrg,
  setActiveUnitCookie,
  signInAndAttachSession,
  uniqueNationalWhatsapp,
} from '../helpers/session'
import { orgSlug } from '../pages'

type CustomerRow = { id: string; userId: string; homeUnitId: string | null }

async function listCustomers(orgId: string): Promise<CustomerRow[]> {
  const rows = await rowsByOrg('customers', orgId)
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    homeUnitId: typeof r.home_unit_id === 'string' ? r.home_unit_id : null,
  }))
}

async function sendInvite(
  page: Page,
  fields: { name?: string; whatsapp: string; birthDate?: string },
): Promise<URL> {
  await page.goto('/customers')
  await page.getByRole('button', { name: 'Novo cliente' }).click()
  const dialog = page.getByRole('dialog')
  if (fields.name) await dialog.locator('input[name="name"]').fill(fields.name)
  await dialog.locator('input[name="whatsapp"]').fill(fields.whatsapp)
  if (fields.birthDate) await fillBirthDate(page, fields.birthDate)
  const popup = page.waitForEvent('popup')
  await dialog.getByRole('button', { name: 'Enviar convite pelo WhatsApp' }).click()
  const opened = await popup
  await opened.waitForURL(/whatsapp/, { timeout: 10_000, waitUntil: 'commit' })
  const link = /https?:\/\/\S+\/signup\?\S+/.exec(decodeURIComponent(opened.url()))
  await opened.close()
  await expect(dialog).toBeHidden()
  expect(link).not.toBeNull()
  return new URL(link![0])
}

function returnPath(slug: string, unitSlug: string, invite: URL): string {
  const params = new URLSearchParams()
  for (const key of ['customer', 'claim']) {
    const value = invite.searchParams.get(key)
    if (value) params.set(key, value)
  }
  const query = params.toString()
  return `/${slug}/${unitSlug}${query ? `?${query}` : ''}`
}

test.describe(
  'Convite de cliente: vínculo à conta e pré-preenchimento',
  { tag: '@critical' },
  () => {
    test.use({ orgInput: { unitCount: 2, memberOperationCount: 1 } })

    test('o convite chega pré-preenchido com o que a recepção digitou', async ({
      org,
      authedPage,
      context: ownerContext,
      browser,
      baseURL,
    }) => {
      const slug = orgSlug(org.orgId)
      await setActiveUnitCookie(ownerContext, org.unitIds[0]!, baseURL ?? undefined)
      const whatsapp = uniqueNationalWhatsapp()
      const invite = await sendInvite(authedPage, {
        name: 'Maria Recepção',
        whatsapp,
        birthDate: '05/05/1995',
      })
      expect(invite.searchParams.get('claim')).toBeTruthy()

      const visitor = await seedAuthUser({ completionCompleted: false })
      const context = await browser.newContext({ baseURL: baseURL ?? undefined })
      const page = await context.newPage()
      await signInAndAttachSession(context, visitor.email, visitor.password, baseURL ?? undefined)
      const next = returnPath(slug, 'unidade-1', invite)
      await page.goto(`/onboarding/profile?next=${encodeURIComponent(next)}`)

      await expect(page.getByText('Maria Recepção')).toBeVisible()
      await expect(page.getByRole('textbox', { name: /whatsapp/i })).not.toHaveValue('')
      await page.getByRole('button', { name: /continuar/i }).click()
      await page.waitForURL(new RegExp(`/${slug}/unidade-1$`), { timeout: 10_000 })

      const customers = await listCustomers(org.orgId)
      expect(customers.filter((c) => c.userId === visitor.uid)).toHaveLength(1)
      const user = await readUser(visitor.uid)
      expect(user?.mobile).toBe(`55${whatsapp}`)
      expect(user?.birthDate).toBe('1995-05-05')
      await context.close()
    })

    test('quem já tem conta aceita o convite de outra unidade sem erro nem cliente duplicado', async ({
      org,
      authedPage,
      context: ownerContext,
      browser,
      baseURL,
    }) => {
      const slug = orgSlug(org.orgId)
      const existing = await seedAuthUser({ completionCompleted: true })
      const existingUser = await readUser(existing.uid)
      const mobile = existingUser!.mobile!
      await seedCustomerShadowForUser(org.orgId, existing.uid)

      await setActiveUnitCookie(ownerContext, org.unitIds[1]!, baseURL ?? undefined)
      const invite = await sendInvite(authedPage, { name: 'Outro Nome', whatsapp: mobile.slice(2) })
      expect(invite.searchParams.get('claim')).toBeTruthy()

      const stranger = await seedAuthUser({ completionCompleted: true })
      const strangerMobile = (await readUser(stranger.uid))!.mobile!
      const second = await sendInvite(authedPage, { whatsapp: strangerMobile.slice(2) })
      expect(second.searchParams.get('claim')).toBeTruthy()

      const context = await browser.newContext({ baseURL: baseURL ?? undefined })
      const page = await context.newPage()
      await signInAndAttachSession(context, stranger.email, stranger.password, baseURL ?? undefined)
      const next = returnPath(slug, 'unidade-2', second)
      await page.goto(`/onboarding/profile?next=${encodeURIComponent(next)}`)
      await page.waitForURL(new RegExp(`/${slug}/unidade-2$`), { timeout: 10_000 })

      const customers = await listCustomers(org.orgId)
      expect(customers.filter((c) => c.userId === existing.uid)).toHaveLength(1)
      const strangerCustomers = customers.filter((c) => c.userId === stranger.uid)
      expect(strangerCustomers).toHaveLength(1)
      expect(strangerCustomers[0]!.homeUnitId).toBe(org.unitIds[1])
      expect((await readUser(stranger.uid))?.mobile).toBe(strangerMobile)
      await context.close()
    })

    test('dono de outra empresa, com outra conta e o mesmo WhatsApp, vira cliente pelo convite', async ({
      org,
      authedPage,
      context: ownerContext,
      browser,
      baseURL,
    }) => {
      const slug = orgSlug(org.orgId)
      const otherBusiness = await seedOrg({ unitCount: 1, memberOperationCount: 1 })
      const sharedMobile = (await readUser(otherBusiness.uid))!.mobile!

      await setActiveUnitCookie(ownerContext, org.unitIds[0]!, baseURL ?? undefined)
      const invite = await sendInvite(authedPage, {
        name: 'Dono da Outra',
        whatsapp: sharedMobile.slice(2),
        birthDate: '01/01/1985',
      })
      expect(invite.searchParams.get('claim')).toBeTruthy()

      const secondAccount = await seedAuthUser({ completionCompleted: false })
      const context = await browser.newContext({ baseURL: baseURL ?? undefined })
      const page = await context.newPage()
      await signInAndAttachSession(
        context,
        secondAccount.email,
        secondAccount.password,
        baseURL ?? undefined,
      )
      const next = returnPath(slug, 'unidade-1', invite)
      await page.goto(`/onboarding/profile?next=${encodeURIComponent(next)}`)
      await expect(page.getByText('Dono da Outra')).toBeVisible()
      await page.getByRole('button', { name: /continuar/i }).click()
      await page.waitForURL(new RegExp(`/${slug}/unidade-1$`), { timeout: 10_000 })

      const customers = await listCustomers(org.orgId)
      expect(customers.filter((c) => c.userId === secondAccount.uid)).toHaveLength(1)
      expect((await readUser(secondAccount.uid))?.mobile).toBe(sharedMobile)
      expect((await readUser(otherBusiness.uid))?.mobile).toBe(sharedMobile)
      await context.close()
    })
  },
)
