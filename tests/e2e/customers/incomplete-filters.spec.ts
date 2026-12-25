import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { seedCustomer, uniqueWhatsapp } from '../helpers/session'

const ADDRESS = {
  postalCode: '69005070',
  state: 'AM',
  city: 'Manaus',
  neighborhood: 'Centro',
  street: 'Rua A',
  number: '1',
  complement: null,
}

type Gap = 'taxId' | 'mobile' | 'address' | 'email' | 'birthDate'

const GAPS: { gap: Gap; label: string; name: string }[] = [
  { gap: 'taxId', label: 'Sem CPF/CNPJ', name: 'Inc Sem Documento' },
  { gap: 'mobile', label: 'Sem WhatsApp', name: 'Inc Sem Celular' },
  { gap: 'address', label: 'Sem endereço', name: 'Inc Sem Endereco' },
  { gap: 'email', label: 'Sem e-mail', name: 'Inc Sem Email' },
  { gap: 'birthDate', label: 'Sem data de nascimento', name: 'Inc Sem Nascimento' },
]

async function seedProfile(orgId: string, name: string, missing: Gap | null): Promise<void> {
  const userId = `e2e-user-inc-${name.replace(/\W/g, '')}-${Date.now()}`
  await seedCustomer(orgId, {
    name,
    userId,
    mobile: missing === 'mobile' ? null : uniqueWhatsapp(),
    email: missing === 'email' ? null : `${userId}@example.com`,
  })
  const { error } = await adminDb()
    .from('users')
    .update({
      tax_identity: missing === 'taxId' ? null : { kind: 'individual', taxId: '52998224725' },
      address: missing === 'address' ? null : ADDRESS,
      birth_date: missing === 'birthDate' ? null : '1990-05-10',
    })
    .eq('uid', userId)
  if (error) throw new Error(error.message)
}

async function seedAll(orgId: string): Promise<void> {
  await seedProfile(orgId, 'Inc Completo', null)
  for (const { name, gap } of GAPS) await seedProfile(orgId, name, gap)
}

async function toggleGap(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: /^Filtros/ }).click()
  await page.getByRole('menuitemcheckbox', { name: new RegExp(label) }).click()
  await page.keyboard.press('Escape')
}

test.describe('Clientes — filtros de cadastro incompleto (#570)', () => {
  for (const { gap, label, name } of GAPS) {
    test(`"${label}" mostra só quem não tem o dado`, async ({ org, authedPage }) => {
      await seedAll(org.orgId)
      await authedPage.goto('/customers?page=2')

      await authedPage.getByRole('button', { name: /^Filtros/ }).click()
      await expect(
        authedPage.getByRole('menuitemcheckbox', { name: new RegExp(`${label}.*1`) }),
      ).toBeVisible()
      await authedPage.keyboard.press('Escape')

      await toggleGap(authedPage, label)
      await expect(authedPage).toHaveURL(new RegExp(`missing=${gap}`))
      await expect(authedPage).not.toHaveURL(/page=/)
      await expect(authedPage.getByText(name, { exact: true })).toBeVisible()
      await expect(authedPage.getByText('Inc Completo', { exact: true })).toHaveCount(0)
      for (const other of GAPS.filter((g) => g.gap !== gap)) {
        await expect(authedPage.getByText(other.name, { exact: true })).toHaveCount(0)
      }
    })
  }

  test('combina filtros e limpa pela lista vazia', async ({ org, authedPage }) => {
    await seedAll(org.orgId)
    await authedPage.goto('/customers?missing=taxId,email')

    await expect(authedPage.getByText('Inc Sem Documento', { exact: true })).toBeVisible()
    await expect(authedPage.getByText('Inc Sem Email', { exact: true })).toBeVisible()
    await expect(authedPage.getByText('Inc Sem Celular', { exact: true })).toHaveCount(0)
    await expect(authedPage.getByText('Inc Completo', { exact: true })).toHaveCount(0)

    await authedPage.goto('/customers?missing=taxId&q=Completo')
    await authedPage.getByRole('button', { name: 'Limpar busca e filtros' }).click()
    await expect(authedPage).not.toHaveURL(/missing=/)
    await expect(authedPage.getByText('Inc Completo', { exact: true })).toBeVisible()
  })
})
