import { randomInt } from 'node:crypto'

import { must } from '@/shared/db/query'

import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { seedFiscalUnit } from '../helpers/fiscal'

function unknownEan13(): string {
  const body = [7, 8, 9, ...Array.from({ length: 9 }, () => randomInt(10))]
  const sum = body.reduce((acc, digit, i) => acc + digit * (i % 2 === 0 ? 1 : 3), 0)
  return [...body, (10 - (sum % 10)) % 10].join('')
}

test.describe('Produto sem NCM em empresa que emite nota (#566)', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('o bipe de produto novo com preço salva inativo e pede o NCM', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const code = unknownEan13()

    await authedPage.goto('/catalog/scan')
    await authedPage.getByLabel('Código de barras').fill(code)
    await authedPage.getByLabel('Preço de venda').fill('12,90')
    await authedPage.getByRole('button', { name: 'Registrar' }).click()

    await expect(authedPage.getByText('Sem NCM')).toBeVisible()
    await expect(authedPage.getByText(/Informe o NCM para vender/)).toBeVisible()
    const rows = must(
      await adminDb()
        .from('catalog_items')
        .select('active, ncm, price_cents')
        .eq('org_id', org.orgId)
        .eq('gtin14', `0${code}`),
    )
    expect(rows).toEqual([{ active: false, ncm: null, price_cents: 1290 }])
  })

  test('a importação traz produto sem NCM como inativo sem quebrar o lote', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const importId = `e2e-import-${crypto.randomUUID()}`
    must(
      await adminDb()
        .from('data_imports')
        .insert({
          org_id: org.orgId,
          id: importId,
          source: 'cashbarber',
          entity: 'catalog',
          status: 'preview',
          plan: [
            {
              entity: 'product',
              externalId: '30',
              name: 'Pomada sem NCM',
              categoryExternalId: null,
              priceCents: 3500,
              active: true,
              publicVisible: false,
              sku: 'POM-1',
              gtin14: null,
              stockByBranch: {},
            },
            {
              entity: 'service',
              externalId: '20',
              name: 'Corte importado',
              categoryExternalId: null,
              priceCents: 4000,
              active: true,
              publicVisible: true,
              durationMinutes: 30,
            },
          ],
          summary: { branches: [] },
          home_unit_id: unitId,
          created_by: org.uid,
        }),
    )

    await authedPage.goto('/agenda#settings/import')
    await authedPage.getByRole('dialog').getByRole('button', { name: 'Revisar' }).click()
    const review = authedPage.getByRole('dialog').last()
    await review.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(authedPage.getByText('Catálogo importado')).toBeVisible()
    await expect(authedPage.getByText(/1 produto entrou inativo, sem NCM/)).toBeVisible()

    const items = must(
      await adminDb()
        .from('catalog_items')
        .select('name, active, ncm')
        .eq('org_id', org.orgId)
        .in('name', ['Pomada sem NCM', 'Corte importado']),
    )
    expect(items).toEqual(
      expect.arrayContaining([
        { name: 'Pomada sem NCM', active: false, ncm: null },
        { name: 'Corte importado', active: true, ncm: null },
      ]),
    )
  })
})
