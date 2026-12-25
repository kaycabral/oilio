import { randomInt } from 'node:crypto'

import { must } from '@/shared/db/query'

import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { listItem, rowAction } from '../helpers/list'

function ean13(): string {
  const body = [7, 8, 9, ...Array.from({ length: 9 }, () => randomInt(10))]
  const sum = body.reduce((acc, digit, i) => acc + digit * (i % 2 === 0 ? 1 : 3), 0)
  return [...body, (10 - (sum % 10)) % 10].join('')
}

test.describe('Produto da base: código de barras e "Vendido por" travados (#575)', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('a lista mostra o código, a edição trava a unidade e salva o preço', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    const code = ean13()
    const gtin14 = `0${code}`
    const name = `Produto da base ${Date.now()}`
    const now = new Date().toISOString()
    must(
      await adminDb()
        .from('products')
        .insert({ gtin14, name, source: 'external', name_score: 90, ncm: '33051000' }),
    )
    must(
      await adminDb()
        .from('catalog_items')
        .insert({
          org_id: org.orgId,
          unit_id: unitId,
          id: `e2e-base-${crypto.randomUUID()}`,
          kind: 'product',
          name,
          price_cents: 1000,
          price_visibility: 'visible',
          active: true,
          public_visible: false,
          ncm: '33051000',
          gtin14,
          measure_unit: 'kg',
          created_at: now,
          updated_at: now,
        }),
    )

    await authedPage.goto('/catalog?kind=product')
    await expect(listItem(authedPage, new RegExp(name))).toContainText(code)

    await rowAction(authedPage, new RegExp(name), 'Editar')
    const dialog = authedPage.getByRole('dialog', { name: 'Editar item' })
    await expect(dialog.getByLabel('Código de barras')).toHaveValue(code)
    await expect(dialog.getByLabel('Código de barras')).not.toBeEditable()
    await expect(dialog.getByLabel('Vendido por')).toHaveValue('Quilo (kg)')
    await expect(dialog.getByLabel('Vendido por')).not.toBeEditable()
    await expect(dialog.getByText('Definido pela base de produtos.')).toBeVisible()

    await dialog.getByLabel('Preço (R$)').fill('12,50')
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(dialog).toBeHidden()

    const rows = must(
      await adminDb()
        .from('catalog_items')
        .select('price_cents, measure_unit, gtin14')
        .eq('org_id', org.orgId)
        .eq('name', name),
    )
    expect(rows).toEqual([{ price_cents: 1250, measure_unit: 'kg', gtin14 }])
  })
})
