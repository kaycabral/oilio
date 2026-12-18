import { expect, test } from '../fixtures'
import { rowsWhere, seedOrg, signInAndAttachSession } from '../helpers/session'
import { teamRow } from '../helpers/team'

async function readUserRow(uid: string): Promise<Record<string, unknown> | undefined> {
  return (await rowsWhere('users', 'uid', uid))[0]
}

test.describe('self-service rectification + erasure', () => {
  test('editing own profile reflects live across screens', async ({ context }) => {
    const owner = await seedOrg({ memberOperationCount: 0 })
    await signInAndAttachSession(context, owner.email, owner.password)
    const page = await context.newPage()

    await page.goto('/orders#settings/team')
    await expect(teamRow(page, 'E2E Owner')).toBeVisible()

    const newName = `Renomeado ${Date.now()}`
    await page.goto('/orders#settings/account')
    await expect(page.getByRole('heading', { name: 'Perfil' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Nome completo' }).fill(newName)
    await page.getByRole('textbox', { name: 'Nome completo' }).blur()
    await expect(page.getByText('Perfil atualizado.')).toBeVisible()

    await page.goto('/orders#settings/team')
    await expect(teamRow(page, newName)).toBeVisible()
    await expect(teamRow(page, 'E2E Owner')).toHaveCount(0)

    const userRows = await rowsWhere('users', 'uid', owner.uid)
    expect(userRows[0]?.display_name).toEqual(newName)
  })

  test('erasure scrubs the account row of every PII value', async ({ context }) => {
    const owner = await seedOrg({ memberOperationCount: 0 })
    const originalEmail = owner.email
    await signInAndAttachSession(context, owner.email, owner.password)
    const page = await context.newPage()

    await page.goto('/orders#settings/privacy')
    await expect(page.getByRole('heading', { name: 'Excluir minha conta inteira' })).toBeVisible()
    await page.getByRole('textbox').fill('EXCLUIR')
    await page.getByRole('button', { name: 'Excluir meus dados', exact: true }).click()
    await page.waitForURL('**/login', { timeout: 15_000 })

    const row = await readUserRow(owner.uid)
    expect(row?.anonymized_at).toBeTruthy()
    const serialized = JSON.stringify(row)
    expect(serialized).not.toContain('E2E Owner')
    expect(serialized).not.toContain(originalEmail)
  })
})
