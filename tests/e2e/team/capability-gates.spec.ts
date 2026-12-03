import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { listItem, rowAction } from '../helpers/list'
import { assignCustomRole, seedCatalogItem, setMembershipRole } from '../helpers/session'

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' })

test.describe('Cada permissão abre as próprias telas', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('cargo só com "Ver finanças" abre Financeiro e não Equipe', async ({ org, authedPage }) => {
    const membershipId = `${org.orgId}_${org.uid}`
    await setMembershipRole(membershipId, 'receptionist')
    await assignCustomRole(org.orgId, membershipId, { canViewFinancials: true })

    await authedPage.goto('/finance')
    await expect(authedPage).toHaveURL(/\/finance$/)
    await expect(nav(authedPage).getByRole('link', { name: 'Financeiro' })).toBeVisible()
    await expect(nav(authedPage).getByRole('link', { name: 'Catálogo' })).toHaveCount(0)

    await authedPage.goto('/team')
    await expect(authedPage).toHaveURL(/\/agenda/)
  })

  test('cargo só com catálogo exclui um item e não vê Financeiro', async ({ org, authedPage }) => {
    const membershipId = `${org.orgId}_${org.uid}`
    await setMembershipRole(membershipId, 'receptionist')
    await assignCustomRole(org.orgId, membershipId, { canManageCatalog: true })
    const name = `Item Cargo ${Date.now()}`
    await seedCatalogItem(org.orgId, { name })

    await authedPage.goto('/catalog')
    await rowAction(authedPage, new RegExp(name), 'Excluir')
    await authedPage.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click()
    await expect(listItem(authedPage, new RegExp(name))).toBeHidden({ timeout: 5000 })

    await expect(nav(authedPage).getByRole('link', { name: 'Financeiro' })).toHaveCount(0)
    await authedPage.goto('/finance')
    await expect(authedPage).toHaveURL(/\/agenda/)
  })
})
