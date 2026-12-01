import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { chooseOptionByIndex } from '../helpers/select'
import {
  pgQueryProjection,
  pgReadProjection,
  seedCustomer,
  seedSubscription,
  seedSubscriptionPlan,
  setActiveUnitCookie,
} from '../helpers/session'

async function projectedUnitId(orgId: string, subId: string): Promise<string | undefined> {
  const row = await pgReadProjection('subscriptions', rowRef(orgId, subId))
  const unitId = row?.unit_id
  return typeof unitId === 'string' ? unitId : undefined
}

function mrrValue(page: Page) {
  return page.getByText('MRR', { exact: true }).locator('xpath=../following-sibling::*[1]')
}

test.describe(
  'brief 0043 — Feature-level DoD (assinatura por unidade)',
  { tag: ['@critical', '@journey'] },
  () => {
    test.use({ orgInput: { unitCount: 2, hasBusinessHours: true } })

    test('Cenário 1: assinatura nasce na unidade ativa (sub + charge)', async ({
      org,
      authedPage,
    }) => {
      const unitA = org.unitIds[0]!
      const planLabel = `Plano DoD ${Date.now()}`
      await seedSubscriptionPlan(org.orgId, { name: planLabel })
      await seedCustomer(org.orgId)

      await setActiveUnitCookie(authedPage.context(), unitA)
      await authedPage.goto('/subscriptions/new')
      await chooseOptionByIndex(authedPage, 'Cliente', 0)
      await authedPage.getByRole('button', { name: 'Criar assinatura' }).click()
      await expect(authedPage).toHaveURL(/\/subscriptions\/.+/)
      await expect(authedPage.getByText('Ativa', { exact: true }).first()).toBeVisible({
        timeout: 5000,
      })

      const subId = authedPage.url().split('/subscriptions/')[1]!.split(/[/?#]/)[0]!

      expect(await projectedUnitId(org.orgId, subId)).toBe(unitA)

      const charges = await pgQueryProjection('charges', 'subscription_id', subId)
      expect(charges).toHaveLength(1)
      expect(charges[0]!.unit_id).toBe(unitA)
    })

    test('Cenário 2: MRR reflete só a unidade ativa', async ({ org, authedPage }) => {
      const unitA = org.unitIds[0]!
      const unitB = org.unitIds[1]!
      const custA = await seedCustomer(org.orgId)
      const custB = await seedCustomer(org.orgId)
      await seedSubscription(org.orgId, custA, {
        unitId: unitA,
        priceCents: 10000,
        status: 'active',
      })
      await seedSubscription(org.orgId, custB, {
        unitId: unitB,
        priceCents: 30000,
        status: 'active',
      })

      await setActiveUnitCookie(authedPage.context(), unitA)
      await authedPage.goto('/dashboard')
      await expect(mrrValue(authedPage)).toHaveText('R$ 100,00')

      await setActiveUnitCookie(authedPage.context(), unitB)
      await authedPage.goto('/dashboard')
      await expect(mrrValue(authedPage)).toHaveText('R$ 300,00')
    })

    test('Cenário 3: a projeção do unitId deriva do evento (event-first)', async ({
      org,
      authedPage,
    }) => {
      const unitA = org.unitIds[0]!
      const planLabel = `Plano DoD ES ${Date.now()}`
      await seedSubscriptionPlan(org.orgId, { name: planLabel })
      await seedCustomer(org.orgId)

      await setActiveUnitCookie(authedPage.context(), unitA)
      await authedPage.goto('/subscriptions/new')
      await chooseOptionByIndex(authedPage, 'Cliente', 0)
      await authedPage.getByRole('button', { name: 'Criar assinatura' }).click()
      await expect(authedPage).toHaveURL(/\/subscriptions\/.+/)
      await expect(authedPage.getByText('Ativa', { exact: true }).first()).toBeVisible({
        timeout: 5000,
      })

      const subId = authedPage.url().split('/subscriptions/')[1]!.split(/[/?#]/)[0]!

      expect(await projectedUnitId(org.orgId, subId)).toBe(unitA)
    })
  },
)
