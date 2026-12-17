import { expect, test } from '../fixtures'
import { rowsWhere, seedMember } from '../helpers/session'
import { openMember } from '../helpers/team'

test.describe('Cargos e permissões', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('cria um cargo, atribui a um membro e a permissão vale', async ({ org, authedPage }) => {
    const roleName = `Caixa ${Date.now()}`
    const memberName = 'Membro Cargo E2E'
    const { userId } = await seedMember(org.orgId, {
      role: 'receptionist',
      displayName: memberName,
    })

    await authedPage.goto('/agenda#settings/roles')
    const roles = authedPage.getByRole('list', { name: 'Cargos' })
    await expect(roles.getByRole('listitem').filter({ hasText: /^DonoFixo/ })).toBeVisible()
    await expect(roles.getByRole('listitem').filter({ hasText: /^GerentePadrão/ })).toBeVisible()

    await authedPage.getByRole('button', { name: 'Novo cargo' }).click()
    const editor = authedPage.getByRole('dialog', { name: 'Novo cargo' })
    await editor.getByRole('textbox', { name: /^Nome/ }).fill(roleName)
    await editor.getByRole('switch', { name: 'Gerenciar serviços e produtos' }).click()
    await editor.getByRole('switch', { name: 'Ver finanças' }).click()
    await editor.getByRole('button', { name: 'Criar' }).last().click()
    await expect(editor).toBeHidden()
    await expect(roles.getByRole('listitem').filter({ hasText: roleName })).toBeVisible()

    const settings = authedPage.getByRole('dialog', { name: 'Configurações' })
    await expect(authedPage).toHaveURL(/#settings\/team$/)
    await authedPage.reload()
    await expect(settings.getByRole('tab', { name: 'Membros' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await openMember(authedPage, memberName)
    const dialog = authedPage.getByRole('dialog', { name: memberName, exact: true })
    await dialog.getByRole('radio', { name: new RegExp(`^${roleName}`) }).click()
    await dialog.getByRole('button', { name: 'Salvar' }).last().click()
    await expect(dialog).toBeHidden()

    await expect
      .poll(async () => {
        const [row] = await rowsWhere('memberships', 'id', `${org.orgId}_${userId}`)
        const permissions = JSON.stringify(row?.permissions ?? {})
        return (
          permissions.includes('"canManageCatalog":true') &&
          permissions.includes('"canViewFinancials":true')
        )
      })
      .toBe(true)

    await settings.getByRole('tab', { name: 'Cargos e permissões' }).click()
    const row = settings
      .getByRole('list', { name: 'Cargos' })
      .getByRole('listitem')
      .filter({ hasText: roleName })
    await expect(row).toContainText('1 membro')
  })
})
