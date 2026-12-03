import type { BrowserContext } from '@playwright/test'
import { expect, test } from '../fixtures'
import { fillCatalogName } from '../helpers/forms'
import { listItem } from '../helpers/list'
import { MemberOperationsPage } from '../pages'

const ACTIVE_UNIT_COOKIE = 'activeUnitId'

async function setActiveUnitCookie(
  context: BrowserContext,
  baseURL: string | undefined,
  unitId: string,
): Promise<void> {
  const url = new URL(baseURL ?? 'http://localhost:3005')
  await context.addCookies([
    {
      name: ACTIVE_UNIT_COOKIE,
      value: unitId,
      domain: url.hostname,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
}

test.describe('Definição default na unidade ativa (#1092)', () => {
  test.describe('org multi-unidade', () => {
    test.use({ orgInput: { unitCount: 2, memberOperationCount: 1 } })

    test('novo item de catálogo nasce só na unidade ativa, sem seletor de unidades', async ({
      context,
      org,
      authedPage,
      baseURL,
    }) => {
      const [unitOne, unitTwo] = org.unitIds
      expect(unitOne).toBeTruthy()
      expect(unitTwo).toBeTruthy()
      const name = `Corte Unidade 2 ${Date.now()}`

      await setActiveUnitCookie(context, baseURL, unitTwo!)

      await authedPage.goto('/catalog/new?kind=service')
      await expect(authedPage.getByRole('heading', { name: 'Novo item' })).toBeVisible()
      await expect(authedPage.locator('input[name="unitIds"]')).toHaveCount(0)
      await expect(authedPage.getByRole('group', { name: 'Onde é oferecido' })).toHaveCount(0)

      await fillCatalogName(authedPage, name)
      await authedPage.locator('input[name="priceCents"]').fill('50,00')
      await authedPage.getByRole('button', { name: 'Criar' }).click()
      await expect(listItem(authedPage, name)).toBeVisible()

      await setActiveUnitCookie(context, baseURL, unitOne!)
      await authedPage.goto('/catalog')
      await expect(authedPage.getByText(name, { exact: true })).toHaveCount(0)
    })

    test('editar unidades de um profissional preserva a seleção atual (não reseta pra ativa)', async ({
      context,
      org,
      authedPage,
      baseURL,
    }) => {
      const [, unitTwo] = org.unitIds

      await setActiveUnitCookie(context, baseURL, unitTwo!)

      const pros = new MemberOperationsPage(authedPage)
      const dialog = await pros.openMember('Profissional 1')

      await expect(dialog).toBeVisible()
      const units = pros.multiSelect('Atende em')
      await expect(units).toHaveValue('Todas as unidades')
      await units.click()
      await expect(pros.option('Todas as unidades')).toHaveAttribute('aria-checked', 'true')
      await pros.option('Todas as unidades').click()
      await expect(pros.option('Unidade 1')).toHaveAttribute('aria-checked', 'false')
      await pros.option('Unidade 1').click()
      await pros.option('Unidade 2').click()
      await expect(pros.option('Todas as unidades')).toHaveAttribute('aria-checked', 'false')
      await expect(pros.option('Unidade 1')).toHaveAttribute('aria-checked', 'true')
      await expect(pros.option('Unidade 2')).toHaveAttribute('aria-checked', 'true')
      await authedPage.keyboard.press('Escape')
      await expect(units).toHaveValue('Unidade 1, Unidade 2')
    })
  })
})
