import { expect, test } from '../fixtures'
import { listItem, rowAction } from '../helpers/list'
import {
  rowsWhere,
  seedCatalogItem,
  seedSubscriptionPlan,
  setMembershipRole,
} from '../helpers/session'

test.describe('Gerente = dono, menos excluir conta/empresa', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('gerente exclui um plano', async ({ org, authedPage }) => {
    await setMembershipRole(`${org.orgId}_${org.uid}`, 'manager')
    const name = `Plano Gerente ${Date.now()}`
    await seedSubscriptionPlan(org.orgId, { name, priceCents: 5000 })

    await authedPage.goto('/plans')
    await rowAction(authedPage, new RegExp(name), 'Excluir')
    await authedPage.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click()
    await expect(listItem(authedPage, new RegExp(name))).toBeHidden({ timeout: 5000 })
  })

  test('gerente exclui um item do catálogo', async ({ org, authedPage }) => {
    await setMembershipRole(`${org.orgId}_${org.uid}`, 'manager')
    const name = `Item Gerente ${Date.now()}`
    await seedCatalogItem(org.orgId, { name })

    await authedPage.goto('/catalog')
    await rowAction(authedPage, new RegExp(name), 'Excluir')
    await authedPage.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click()
    await expect(listItem(authedPage, new RegExp(name))).toBeHidden({ timeout: 5000 })
  })

  test('gerente que exclui a própria conta não exclui a empresa', async ({ org, authedPage }) => {
    await setMembershipRole(`${org.orgId}_${org.uid}`, 'manager')

    await authedPage.goto('/agenda#settings/account')
    await authedPage.getByRole('button', { name: 'Excluir conta' }).click()
    const dialog = authedPage.getByRole('alertdialog')
    await dialog.getByRole('button', { name: 'Excluir conta' }).click()
    await authedPage.waitForURL((url) => url.pathname === '/', { timeout: 15_000 })

    const orgs = await rowsWhere('orgs', 'id', org.orgId)
    expect(orgs).toHaveLength(1)
  })
})
