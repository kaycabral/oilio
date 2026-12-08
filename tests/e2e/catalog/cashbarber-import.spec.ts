import { must } from '@/shared/db/query'

import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { seedService } from '../helpers/session'

const PLAN = [
  { entity: 'category', externalId: '10', name: 'Química' },
  {
    entity: 'service',
    externalId: '20',
    name: 'Barba',
    categoryExternalId: null,
    priceCents: 3500,
    active: true,
    publicVisible: true,
    durationMinutes: 30,
  },
  {
    entity: 'service',
    externalId: '21',
    name: 'Barboterapia',
    categoryExternalId: '10',
    priceCents: 6000,
    active: true,
    publicVisible: true,
    durationMinutes: 30,
    notes: ['duration_defaulted'],
  },
  {
    entity: 'product',
    externalId: '30',
    name: 'Cera Modeladora',
    categoryExternalId: '10',
    priceCents: 4200,
    active: true,
    publicVisible: false,
    sku: 'CERA-1',
    gtin14: null,
    stockByBranch: { b1: -2, b2: 9 },
    notes: ['barcode_to_sku'],
  },
]

test.describe('Importar catálogo do Cash Barber (#257)', () => {
  test('revisa, associa o que já existe, cria o resto e traz o estoque da filial escolhida', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    const barbaId = await seedService(org.orgId, {
      name: 'Barba',
      priceCents: 4000,
      unitIds: [unitId],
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
          plan: PLAN,
          summary: {
            branches: [
              { id: 'b1', name: 'Centro' },
              { id: 'b2', name: 'Bairro' },
            ],
          },
          home_unit_id: unitId,
          created_by: org.uid,
        }),
    )

    await authedPage.goto('/agenda#settings/import')
    const dialog = authedPage.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Revisar' }).click()

    const review = authedPage.getByRole('dialog').last()
    await expect(review.getByText('Revise o catálogo antes de importar')).toBeVisible()
    await expect(review.getByText('Sem duração no Cash Barber: entra com 30 min')).toBeVisible()
    await expect(review.getByRole('button', { name: 'Importar', exact: true })).toBeDisabled()

    await expect(review.getByRole('combobox', { name: 'O que fazer com Barba' })).toHaveText(
      'Associar a Barba',
    )
    await review.getByRole('button', { name: /Criar os \d+ sem par/ }).click()

    await review.getByRole('combobox', { name: /filial/ }).click()
    await authedPage.getByRole('option', { name: 'Centro' }).click()
    await expect(review.getByText('Estoque a conferir')).toBeVisible()

    await review.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(authedPage.getByText('Catálogo importado')).toBeVisible()

    const items = must(
      await adminDb()
        .from('catalog_items')
        .select('id, name, price_cents, sku, unit_stock, category_id')
        .eq('org_id', org.orgId),
    )
    const barba = items.find((item) => item.id === barbaId)
    expect(barba?.price_cents).toBe(4000)
    expect(items.filter((item) => item.name === 'Barba')).toHaveLength(1)
    const cera = items.find((item) => item.name === 'Cera Modeladora')
    expect(cera?.sku).toBe('CERA-1')
    expect(cera?.unit_stock).toEqual({ [unitId]: -2 })
    expect(cera?.category_id).not.toBeNull()
    expect(items.some((item) => item.name === 'Barboterapia')).toBe(true)
  })
})
