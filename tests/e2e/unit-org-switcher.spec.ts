import { expect, test } from './fixtures'
import { accountMenuTrigger, chooseOrg, expectContextSwitch } from './helpers/context-menu'
import {
  rowsWhere,
  seedAdditionalOrg,
  setMembershipUnitId,
  signInAndAttachSession,
} from './helpers/session'

test.describe('Seletor de contexto (unidade + org)', () => {
  test.describe('gerente multi-unidade — interstitial no 1º acesso', () => {
    test.use({ orgInput: { unitCount: 3 } })

    test('1º acesso mostra interstitial, escolhe unidade, opera e troca pelo switcher', async ({
      authedPage,
    }) => {
      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/select-unit$/)
      await expect(authedPage.getByText('Escolha a unidade')).toBeVisible()

      await authedPage.getByRole('button', { name: 'Unidade 2' }).click()
      await expect(authedPage).toHaveURL(/\/agenda$/)

      const switcher = accountMenuTrigger(authedPage)
      await expect(switcher).toContainText('Unidade 2')
      await expectContextSwitch(authedPage, true)

      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/agenda$/)
      await expect(accountMenuTrigger(authedPage)).toContainText('Unidade 2')

      await switcher.click()
      const unit3Item = authedPage.getByRole('menuitemradio', { name: 'Unidade 3' })
      await expect(unit3Item).toBeVisible()
      await unit3Item.click()
      await expect(accountMenuTrigger(authedPage)).toContainText('Unidade 3')

      await expect(authedPage.getByLabel('Unidade ativa')).toHaveCount(0)
    })

    test('nova sessão volta direto à última unidade, sem interstitial', async ({
      authedPage,
      org,
      context,
      baseURL,
    }) => {
      await authedPage.goto('/agenda')
      await authedPage.getByRole('button', { name: 'Unidade 3' }).click()
      await expect(authedPage).toHaveURL(/\/agenda$/)

      await context.clearCookies()
      await signInAndAttachSession(context, org.email, org.password, baseURL ?? undefined)

      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/agenda$/)
      await expect(accountMenuTrigger(authedPage)).toContainText('Unidade 3')
    })
  })

  test.describe('org de 1 unidade — entra direto, sem seletor', () => {
    test.use({ orgInput: { unitCount: 1 } })

    test('sem interstitial; switcher mostra o breadcrumb sem picker de unidade', async ({
      authedPage,
    }) => {
      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/agenda$/)
      const switcher = accountMenuTrigger(authedPage)
      await expect(switcher).toContainText('Unidade 1')
      await expectContextSwitch(authedPage, false)
    })
  })

  test.describe('membro travado em 1 unidade (membership.unitId)', () => {
    test.use({ orgInput: { unitCount: 2 } })

    test('sem interstitial, sem picker; preso na unidade definida', async ({ authedPage, org }) => {
      await setMembershipUnitId(`${org.orgId}_${org.uid}`, org.unitIds[0]!)

      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/agenda$/)

      const switcher = accountMenuTrigger(authedPage)
      await expect(switcher).toContainText('Unidade 1')
      await expectContextSwitch(authedPage, false)

      await authedPage.goto('/select-unit')
      await expect(authedPage).toHaveURL(/\/agenda$/)
    })
  })

  test.describe('User com 2+ orgs — troca de org reseta a unidade', () => {
    test.use({ orgInput: { unitCount: 1 } })

    test('switcher de org aparece; trocar não vaza a unidade do org anterior', async ({
      authedPage,
      org,
      context,
      baseURL,
    }) => {
      const second = await seedAdditionalOrg(org.uid, { name: 'Segundo Negócio', unitCount: 2 })

      await signInAndAttachSession(context, org.email, org.password, baseURL ?? undefined)

      await authedPage.goto('/agenda')
      await expect(authedPage).toHaveURL(/\/agenda$/)

      const switcher = accountMenuTrigger(authedPage)
      await expectContextSwitch(authedPage, true)
      await expect(switcher).toContainText('Unidade 1')

      await switcher.click()
      await chooseOrg(authedPage, 'Segundo Negócio')

      await expect(authedPage).toHaveURL(/\/agenda$/)
      await expect(switcher).toContainText('Segundo Negócio Unidade 1')

      const [user] = await rowsWhere('users', 'uid', org.uid)
      expect(user?.current_org_id).toBe(second.orgId)

      await switcher.click()
      await authedPage.getByRole('menuitemradio', { name: 'Segundo Negócio Unidade 2' }).click()
      await expect(switcher).toContainText('Segundo Negócio Unidade 2')

      const [firstOrg] = await rowsWhere('orgs', 'id', org.orgId)
      const firstOrgName = String(firstOrg?.name)
      await switcher.click()
      await chooseOrg(authedPage, firstOrgName)
      await expect(authedPage).toHaveURL(/\/agenda$/)
      await expect(switcher).toContainText(firstOrgName)

      await switcher.click()
      await chooseOrg(authedPage, 'Segundo Negócio')
      await expect(authedPage).toHaveURL(/\/agenda$/)
      await expect(switcher).toContainText('Segundo Negócio Unidade 2')
      await expect(
        authedPage.getByText('Agora em Segundo Negócio · Segundo Negócio Unidade 2'),
      ).toBeVisible()
    })
  })

  test.describe('Novo negócio pelo menu da conta', () => {
    test.use({ orgInput: { unitCount: 1 } })

    test('cria o negócio, troca para ele e abre Negócios para criar a 1ª unidade', async ({
      authedPage,
    }) => {
      const name = `Estúdio ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
      await authedPage.goto('/agenda')
      await accountMenuTrigger(authedPage).click()
      await authedPage.getByRole('menuitem', { name: 'Novo negócio' }).click()

      const dialog = authedPage.getByRole('dialog', { name: 'Novo negócio' })
      await dialog.getByLabel('Nome do negócio').fill(name)
      await dialog.getByRole('combobox', { name: 'Segmento' }).click()
      await authedPage.getByRole('option', { name: 'Barbearia' }).click()
      await dialog.getByRole('button', { name: 'Criar negócio' }).click()

      await expect(authedPage).toHaveURL(/\/orders#settings\/organizations$/)
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Negócio' }),
      ).toBeVisible()
      await expect(authedPage.getByText(`Agora em ${name}`)).toBeVisible()
      await expect(
        authedPage
          .getByRole('dialog')
          .getByRole('region', { name: 'Negócio' })
          .getByLabel('Nome', { exact: true }),
      ).toHaveValue(name)
      expect(new URL(authedPage.url()).hash).toBe('#settings/organizations')
      await authedPage.keyboard.press('Escape')
      await expect(authedPage.getByRole('dialog')).toHaveCount(0)
      await expect(accountMenuTrigger(authedPage)).toContainText(name)
    })
  })
})
