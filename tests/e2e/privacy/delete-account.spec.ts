import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import {
  rowsWhere,
  seedMember,
  seedOrg,
  signInAndAttachSession,
  timestamptzToIso,
} from '../helpers/session'

async function readUserRow(uid: string): Promise<Record<string, unknown> | null> {
  const rows = await rowsWhere('users', 'uid', uid)
  return rows[0] ?? null
}

async function confirmDeleteAccount(page: Page): Promise<void> {
  await page.goto('/agenda#settings/account')
  await page.getByRole('button', { name: 'Excluir conta' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('Excluir sua conta?')).toBeVisible()
  await dialog.getByRole('button', { name: 'Excluir conta' }).click()
}

test.describe('delete account from Perfil', () => {
  test('the sole member deletes the account, the business is erased and lands signed out', async ({
    context,
  }) => {
    const subject = await seedOrg({ memberOperationCount: 0 })
    await signInAndAttachSession(context, subject.email, subject.password)
    const page = await context.newPage()

    await confirmDeleteAccount(page)
    await page.waitForURL((url) => url.pathname === '/', { timeout: 15_000 })

    const after = await readUserRow(subject.uid)
    expect(after?.display_name).toBeNull()
    expect(after?.email).toBeNull()
    expect(timestamptzToIso(after?.anonymized_at)).toBeTruthy()
    expect(await rowsWhere('orgs', 'org_id', subject.orgId)).toEqual([])
    expect(await rowsWhere('units', 'org_id', subject.orgId)).toEqual([])
    expect(await rowsWhere('memberships', 'org_id', subject.orgId)).toEqual([])

    await page.goto('/agenda')
    await page.waitForURL('**/login**')
  })

  test('the sole owner of an org with other members is refused', async ({ context }) => {
    const subject = await seedOrg({ memberOperationCount: 0 })
    await seedMember(subject.orgId, { role: 'manager', displayName: 'Gerente E2E' })
    await signInAndAttachSession(context, subject.email, subject.password)
    const page = await context.newPage()

    await confirmDeleteAccount(page)
    await expect(page.getByText(/único proprietário/)).toBeVisible()

    const after = await readUserRow(subject.uid)
    expect(after?.display_name).toBeTruthy()
    expect(after?.anonymized_at ?? null).toBeNull()
    expect(await rowsWhere('orgs', 'org_id', subject.orgId)).toHaveLength(1)
  })
})
